import type { SavedParcelProperty } from "../data/parcels.ts";
import type { LiveAsset } from "./mcp.ts";

export interface FolioHoldingsSnapshot {
  key: string;
  properties: SavedParcelProperty[];
  assets: LiveAsset[];
  propertyTotal: number;
  assetTotal: number;
  tagsInUse: { tag: string; count: number }[];
  limit: number;
}

let snapshot: FolioHoldingsSnapshot | null = null;
const listeners = new Set<() => void>();

export function holdingsKey(officeId: string, tags: string, match: string): string {
  return `${officeId}:${tags}:${match}`;
}

export function rememberHoldings(next: FolioHoldingsSnapshot): void {
  snapshot = next;
  for (const fn of listeners) fn();
}

export function readHoldings(key: string): FolioHoldingsSnapshot | null {
  return snapshot?.key === key ? snapshot : null;
}

export function clearHoldings(): void {
  snapshot = null;
  for (const fn of listeners) fn();
}

export function onHoldings(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
