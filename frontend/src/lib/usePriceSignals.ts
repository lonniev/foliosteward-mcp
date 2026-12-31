import { useEffect, useState } from "react";
import { getPricingModel, mayAutoCallTool, type PricingModelResult } from "@tollbooth-dpyc/web";

let model: PricingModelResult | null = null;
let pending: Promise<PricingModelResult | null> | null = null;

function readPriceModel(): PricingModelResult | null {
  return model;
}

async function loadPriceSignals(): Promise<PricingModelResult | null> {
  if (model) return model;
  if (!pending) {
    pending = getPricingModel()
      .then((answer) => {
        model = answer;
        return model;
      })
      .catch(() => {
        model = { status: "error" };
        return model;
      });
  }
  return pending;
}

/** Test hook: pin the published price list without calling the operator. */
export function setPriceModelForTest(next: PricingModelResult | null): void {
  model = next;
  pending = next ? Promise.resolve(next) : null;
}

export function clearPriceSignals(): void {
  model = null;
  pending = null;
}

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
