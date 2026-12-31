import type { FolioSectionCounts } from "../components/FolioSideNav.tsx";
import type { FolioSectionId } from "./folioSections.ts";

let counts: FolioSectionCounts = {};
const listeners = new Set<() => void>();

export function rememberSectionCount(section: FolioSectionId, total: number): void {
  if (counts[section] === total) return;
  counts = { ...counts, [section]: total };
  for (const fn of listeners) fn();
}

export function readSectionCounts(): FolioSectionCounts {
  return counts;
}

export function clearSectionCounts(): void {
  counts = {};
  for (const fn of listeners) fn();
}

export function onSectionCounts(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
