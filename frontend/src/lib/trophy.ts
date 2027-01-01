import type { SavedParcelProperty } from "../data/parcels.ts";
import type { LiveAsset } from "./mcp.ts";
import { fallbackPhoto } from "./propertyPhoto.ts";
import { categoryFromTags, tagsFromRecord } from "./tags.ts";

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
  tags: string[];
  photo: string;
  valueUsd: number | null;
  specLabel: string;
  specValue: string;
  status: string;
  property?: SavedParcelProperty;
  asset?: LiveAsset;
  /** Implements and accessories kept with this asset. */
  attached?: TrophyItem[];
}

/** Lists every asset, each implement just after the asset it is used with. That asset also names its implements. */
export function withAttached(items: TrophyItem[]): TrophyItem[] {
  const ids = new Set(items.map((item) => item.id));
  const parentOf = (item: TrophyItem) => item.asset?.parent_asset_id || "";
  return items
    .filter((item) => !ids.has(parentOf(item)))
    .flatMap((item) => {
      const attached = items.filter((other) => parentOf(other) === item.id);
      return attached.length ? [{ ...item, attached }, ...attached] : [item];
    });
}

export function propertyTrophy(row: SavedParcelProperty, imageRef?: string | null): TrophyItem {
  const value = row.estimated_value_usd ?? row.assessed_total ?? null;
  return {
    id: row.id,
    officeId: row.officeId,
    kind: "property",
    name: row.name,
    category: "property",
    tags: tagsFromRecord(row, "property"),
    photo: fallbackPhoto({ ...row, image_ref: imageRef || row.image_ref }),
    valueUsd: value,
    specLabel: "Acres",
    specValue: row.acreage == null ? "—" : String(row.acreage),
    status: "",
    property: row,
  };
}

export function assetTrophy(row: LiveAsset): TrophyItem {
  const tags = tagsFromRecord(row, "asset");
  const category = row.category || categoryFromTags(tags);
  return {
    id: row.id,
    officeId: row.office_id,
    kind: "asset",
    name: row.name,
    category,
    tags,
    photo: photoFor(category, row.image_ref),
    valueUsd: row.estimated_value_usd ?? null,
    specLabel: "Tags",
    specValue: tags.map((tag) => `#${tag}`).join(" ") || "—",
    status: "",
    asset: { ...row, tags, category },
  };
}
