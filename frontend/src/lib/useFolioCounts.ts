import { useEffect, useState } from "react";
import type { FolioSectionCounts } from "../components/FolioSideNav.tsx";
import { onSectionCounts, readSectionCounts } from "./folioCounts.ts";

/** Sidebar totals taken from lists the Folio has already loaded. */
export function useFolioCounts(): FolioSectionCounts {
  const [counts, setCounts] = useState(readSectionCounts);
  useEffect(() => onSectionCounts(() => setCounts(readSectionCounts())), []);
  return counts;
}
