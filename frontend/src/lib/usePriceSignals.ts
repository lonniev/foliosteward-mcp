import { useEffect, useState } from "react";
import { loadPriceSignals, mayAutoCallTool, readPriceModel } from "./priceSignals.ts";

/** Load the free price list once, then say whether a tool may run on its own. */
export function usePriceSignals() {
  const [ready, setReady] = useState(Boolean(readPriceModel()));
  useEffect(() => {
    let cancelled = false;
    void loadPriceSignals().then(() => {
      if (!cancelled) setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return {
    ready,
    mayAutoCall: (tool: string) => ready && mayAutoCallTool(readPriceModel(), tool),
  };
}
