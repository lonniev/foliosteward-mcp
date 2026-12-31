import type { SortDir } from "@tollbooth-dpyc/web";
import type {
  CardGalleryClassNames,
  GhostedPreviewClassNames,
  PageControlsClassNames,
  SortHeaderClassNames,
  TableFilterClassNames,
  TableShellClassNames,
} from "@tollbooth-dpyc/web/react";

/** FolioSteward look for the shared table frame. */
export const TABLE_SHELL: TableShellClassNames = { root: "table-wrap", table: "data" };
export const TABLE_SHELL_COMPACT: TableShellClassNames = { root: "table-wrap", table: "data data-compact" };

export const PAGE_CONTROLS: PageControlsClassNames = {
  root: "nav-row table-pages",
  chip: "chip",
  label: "muted num",
};

export const SORT_HEADER: SortHeaderClassNames = {
  button: "table-sort",
  active: "table-sort-on",
  arrow: "table-sort-arrow",
};

export const TABLE_FILTER: TableFilterClassNames = {
  root: "nav-row wrap-row table-filter",
  search: "table-filter-search",
  input: "field",
  chip: "chip",
  dates: "table-filter-dates",
  select: "field",
  date: "field",
  clear: "vault-filter-clear",
};

export const VAULT_FILTER: TableFilterClassNames = {
  ...TABLE_FILTER,
  root: "vault-filters table-filter",
};

export const TROPHY_GALLERY: CardGalleryClassNames = {
  root: "trophy-gallery",
  header: "meta-row",
  controls: "card-actions",
  chip: "chip",
  track: "trophy-carousel",
  card: "trophy-card",
  media: "trophy-media",
  image: "trophy-photo",
  body: "trophy-body",
  caption: "trophy-name",
};

export const PEOPLE_GALLERY: CardGalleryClassNames = {
  root: "people-gallery",
  track: "people-gallery-track",
  card: "trophy-card people-card",
  media: "people-monogram-frame",
  image: "people-portrait",
  placeholder: "people-monogram-frame",
  monogram: "people-monogram",
  body: "trophy-body",
  caption: "trophy-name",
};

export const GHOST_FOLIO: GhostedPreviewClassNames = {
  preview: "folio-ghost trophy-carousel has-photos",
  gallery: "trophy-carousel",
  card: "trophy-card ghost-card",
  image: "trophy-photo ghost-photo",
  bar: "ghost-bar",
  barShort: "short",
  chip: "ghost-chip",
};

export const GHOST_PEOPLE: GhostedPreviewClassNames = {
  preview: "folio-ghost people-ghost people-gallery has-photos",
  gallery: "people-gallery",
  card: "trophy-card ghost-card people-card",
  image: "ghost-portrait people-portrait",
  bar: "ghost-bar",
  barShort: "short",
  chip: "ghost-chip",
};

export const GHOST_TABLE: GhostedPreviewClassNames = {
  preview: "folio-ghost",
  toolbar: "ghost-toolbar",
  search: "ghost-bar ghost-search",
  bar: "ghost-bar",
  barShort: "short",
  chip: "ghost-chip",
  tableRoot: "table-wrap",
  table: "data",
};

export const GHOST_PEOPLE_TABLE: GhostedPreviewClassNames = {
  ...GHOST_TABLE,
  preview: "folio-ghost people-ghost",
};

export const DATE_PRESET_LABELS: Record<string, string> = {
  any: "Any time",
  "30": "Last 30 days",
  "90": "Last 90 days",
  year: "This year",
  custom: "Custom",
};

/** Page index from a server offset. */
export function pageFromOffset(offset: number, pageSize: number): number {
  if (!(pageSize > 0)) return 0;
  return Math.max(0, Math.floor(offset / pageSize));
}

/**
 * Sort a list the table already holds. The SDK ships `nextSort` / `ariaSort`
 * for the header; it does not sort row values.
 */
export function sortRows<T>(
  rows: readonly T[],
  col: string,
  dir: SortDir,
  value: (row: T, col: string) => string | number | null | undefined,
): T[] {
  if (!col) return [...rows];
  const copy = [...rows];
  copy.sort((left, right) => {
    const a = value(left, col);
    const b = value(right, col);
    const emptyA = a == null || a === "";
    const emptyB = b == null || b === "";
    if (emptyA && emptyB) return 0;
    if (emptyA) return 1;
    if (emptyB) return -1;
    const cmp = typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), undefined, { numeric: true });
    return dir === "asc" ? cmp : -cmp;
  });
  return copy;
}
