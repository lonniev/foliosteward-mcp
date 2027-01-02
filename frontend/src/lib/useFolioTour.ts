import { useEffect, useSyncExternalStore } from "react";
import { useTour } from "@tollbooth-dpyc/web/react";

let held = 0;
const watchers = new Set<() => void>();

function change(by: 1 | -1) {
  held += by;
  watchers.forEach((tell) => tell());
}

function watch(tell: () => void) {
  watchers.add(tell);
  return () => { watchers.delete(tell); };
}

/** While this dialog or form is open, no page offers its tour. */
export function useHoldTour() {
  useEffect(() => {
    change(1);
    return () => change(-1);
  }, []);
}

/**
 * Offer this page's tour, once the page has drawn what the tour points at.
 * The offer waits while someone is in a dialog or writing in a form.
 */
export function useFolioTour(page: string, ready = true) {
  const busy = useSyncExternalStore(watch, () => held > 0);
  useTour(page, { ready, busy });
}
