/**
 * Price signals for FolioSteward.
 *
 * The published package on npm does not export this helper yet, so the Folio
 * keeps the same rules locally: free or 1-sat tools may run on load; every
 * other tool, and any unread price, waits for the person to ask.
 */

import { getPricingModel, type PricingModelResult } from "@tollbooth-dpyc/web";

let model: PricingModelResult | null = null;
let pending: Promise<PricingModelResult | null> | null = null;

export function mayAutoCallPrice(sats: number | null | undefined): boolean {
  return sats === 0 || sats === 1;
}

function namesOf(tool: { tool_name?: string; tool_id?: string }): string[] {
  const full = String(tool.tool_name || "");
  const cut = full.indexOf("_");
  const short = cut >= 0 ? full.slice(cut + 1) : full;
  return [full, short, String(tool.tool_id || "")].filter(Boolean);
}

export function priceSatsForTool(source: PricingModelResult | null | undefined, toolName: string): number | null {
  if (!source || source.status === "error" || !Array.isArray(source.tools)) return null;
  const wanted = (toolName || "").trim();
  if (!wanted) return null;
  const hit = source.tools.find((tool) => namesOf(tool).includes(wanted));
  if (!hit || hit.priced === false) return null;
  return typeof hit.price_sats === "number" ? hit.price_sats : null;
}

export function mayAutoCallTool(source: PricingModelResult | null | undefined, toolName: string): boolean {
  return mayAutoCallPrice(priceSatsForTool(source, toolName));
}

export function readPriceModel(): PricingModelResult | null {
  return model;
}

export async function loadPriceSignals(): Promise<PricingModelResult | null> {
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

export function setPriceModelForTest(next: PricingModelResult | null): void {
  model = next;
  pending = next ? Promise.resolve(next) : null;
}

export function clearPriceSignals(): void {
  model = null;
  pending = null;
}
