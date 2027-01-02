/** What a saved valuation says about a property or asset: the figure, its range, and the sales it rests on. */

import type { LiveComparable, LiveValuation } from "./mcp.ts";
import { usd } from "./money.ts";
import { parseIsoDate } from "./schedule.ts";

const MARKET = new Set(["market_estimate", "appraisal", "retail_comp"]);

const KIND_WORDS: Record<string, string> = {
  market_estimate: "Market estimate",
  appraisal: "Appraisal",
  retail_comp: "Retail price",
  assessed: "Assessed",
  purchase: "Purchase",
  insured: "Insured value",
};

export function valueKind(kind: string): string {
  return KIND_WORDS[kind] ?? kind.replaceAll("_", " ");
}

/** "October 2026", or the text itself when it is not a date. */
export function monthYear(value: string | undefined | null): string {
  if (!value) return "";
  if (!/^\d{4}-\d{2}/.test(value)) return value;
  return parseIsoDate(value.length === 7 ? `${value}-01` : value).toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

export function newestFirst(rows: LiveValuation[]): LiveValuation[] {
  return [...rows].sort((a, b) => (b.as_of || "").localeCompare(a.as_of || ""));
}

/**
 * The valuation behind the headline: the newest one of the market that gives the same figure.
 * A figure edited since has no valuation behind it, so its range and sales are not shown as if it did.
 */
export function basisOf(rows: LiveValuation[], headline: number | null | undefined): LiveValuation | null {
  const market = newestFirst(rows).filter((row) => MARKET.has(row.kind));
  if (headline == null) return market[0] ?? null;
  return market.find((row) => Math.round(row.value_usd) === Math.round(headline)) ?? null;
}

export interface PriceMark {
  key: string;
  at: number;
  price: number;
  comparable: LiveComparable;
}

export interface PriceScale {
  from: number;
  to: number;
  value: number;
  band: { left: number; width: number } | null;
  marks: PriceMark[];
}

/** Where each price falls along one line, as a percentage. Null when there is nothing to set the value against. */
export function priceScale(basis: LiveValuation): PriceScale | null {
  const comparables = basis.comparables ?? [];
  const ranged = basis.low_usd != null && basis.high_usd != null && basis.high_usd > basis.low_usd;
  const prices = [basis.value_usd, ...comparables.map((row) => row.price_usd), ...(ranged ? [basis.low_usd!, basis.high_usd!] : [])];
  const from = Math.min(...prices);
  const to = Math.max(...prices);
  if (to <= from) return null;
  // The ends keep clear of the edges, so no mark is cut in half.
  const at = (price: number) => 2 + ((price - from) / (to - from)) * 96;
  return {
    from,
    to,
    value: at(basis.value_usd),
    band: ranged ? { left: at(basis.low_usd!), width: at(basis.high_usd!) - at(basis.low_usd!) } : null,
    marks: comparables.map((comparable, index) => ({ key: `${index}-${comparable.label}`, at: at(comparable.price_usd), price: comparable.price_usd, comparable })),
  };
}

export function comparableWords(row: LiveComparable): string {
  return [`${row.basis === "sold" ? "Sold" : "Asking"}${row.on ? ` ${monthYear(row.on)}` : ""}`, row.detail].filter(Boolean).join(" · ");
}

export function rangeWords(basis: LiveValuation): string {
  return basis.low_usd != null && basis.high_usd != null ? `${usd(basis.low_usd)} to ${usd(basis.high_usd)}` : "";
}

/** Pages a person opens in their own browser. FolioSteward never reads them: both sites forbid it. */
export function zillowUrl(address: string): string {
  const slug = address.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "");
  return `https://www.zillow.com/homes/${encodeURIComponent(slug)}_rb/`;
}

export function ebaySoldUrl(name: string): string {
  return `https://www.ebay.com/sch/i.html?${new URLSearchParams({ _nkw: name, LH_Sold: "1", LH_Complete: "1" })}`;
}
