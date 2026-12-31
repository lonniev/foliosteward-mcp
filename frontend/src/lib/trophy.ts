import type { SavedParcelProperty } from "../data/parcels.ts";
import type { LiveAsset } from "./mcp.ts";
import { fallbackPhoto } from "./propertyPhoto.ts";

export const CATEGORY_PHOTO: Record<string, string> = {
  house: "/images/houses.jpg",
  yacht: "/images/yachts.jpg",
  plane: "/images/planes.jpg",
  auto: "/images/autos.jpg",
  golf: "/images/golf.jpg",
  falconry: "/images/falconry.jpg",
  fine_art: "/images/houses.jpg",
  boat: "/images/yachts.jpg",
  real_estate: "/images/houses.jpg",
  property: "/images/houses.jpg",
};

export const CATEGORY_LABEL: Record<string, string> = {
  house: "House",
  yacht: "Yacht",
  plane: "Plane",
  auto: "Auto",
  golf: "Golf",
  falconry: "Falconry",
  fine_art: "Fine art",
  boat: "Boat",
  real_estate: "Real estate",
  property: "Property",
};

export function photoFor(category: string, imageRef?: string | null): string {
  if (imageRef && imageRef.trim()) return imageRef;
  return CATEGORY_PHOTO[category] ?? "/images/houses.jpg";
}

export function usd(value: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value);
}

export type TrophyKind = "property" | "asset";

export interface TrophyItem {
  id: string;
  officeId: string;
  kind: TrophyKind;
  name: string;
  category: string;
  photo: string;
  valueUsd: number | null;
  specLabel: string;
  specValue: string;
  status: string;
  property?: SavedParcelProperty;
  asset?: LiveAsset;
}

export function propertyTrophy(row: SavedParcelProperty, imageRef?: string | null): TrophyItem {
  const value = row.estimated_value_usd ?? row.assessed_total ?? null;
  return {
    id: row.id,
    officeId: row.officeId,
    kind: "property",
    name: row.name,
    category: "property",
    photo: fallbackPhoto({ ...row, image_ref: imageRef || row.image_ref }),
    valueUsd: value,
    specLabel: "Acres",
    specValue: row.acreage == null ? "—" : String(row.acreage),
    status: row.location ? "Located" : row.goodearth_plot_id ? "Plot" : "On folio",
    property: row,
  };
}

export function assetTrophy(row: LiveAsset): TrophyItem {
  return {
    id: row.id,
    officeId: row.office_id,
    kind: "asset",
    name: row.name,
    category: row.category,
    photo: photoFor(row.category, row.image_ref),
    valueUsd: row.estimated_value_usd ?? null,
    specLabel: "Type",
    specValue: CATEGORY_LABEL[row.category] ?? row.category,
    status: "On folio",
    asset: row,
  };
}
