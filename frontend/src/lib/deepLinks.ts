/**
 * Deep links from a FolioSteward record into the services it composes with:
 * CommissionMarket, to commission work on an asset, property, or Task,
 * and Purser, to fund a crew member's Tollbooth tool use.
 *
 * Every FolioSteward record is named by a ref, `folio://office/<office_id>/<kind>/<id>`,
 * where <kind> is the record kind: asset, property, task, or staff.
 */

export const COMMISSION_MARKET_URL = "https://commissionmarket.tollbooth-dpyc.com";
export const PURSER_URL = "https://purser.tollbooth-dpyc.com";

export type FolioKind = "asset" | "property" | "task" | "staff";

export function folioRef(officeId: string, kind: FolioKind, id: string): string {
  return `folio://office/${officeId}/${kind}/${id}`;
}

/**
 * CommissionMarket's new-commission page, carrying the source ref and a title.
 *
 * `project` is left out on purpose: it is a CommissionMarket Project id, and a
 * family office does not know which Project the commission belongs in. Without
 * it, CommissionMarket asks the person to pick a Project and keeps `ref` and `title`.
 */
export function commissionForAssetHref(source: { officeId: string; kind: FolioKind; id: string; title: string }): string {
  const params = new URLSearchParams({ ref: folioRef(source.officeId, source.kind, source.id) });
  const title = source.title.trim();
  if (title) params.set("title", title);
  return `${COMMISSION_MARKET_URL}/commissions/new?${params.toString()}`;
}

/** CommissionMarket's new-commission page, with the whole office as its source, so what is posted lists itself in the folio. */
export function newCommissionHref(officeId: string): string {
  return `${COMMISSION_MARKET_URL}/commissions/new?${new URLSearchParams({ ref: `folio://office/${officeId}` }).toString()}`;
}

/** Purser's People page, opened at the sponsored person's row. Purser addresses a row by the person's npub. */
export function fundCrewMemberHref(npub: string): string {
  return `${PURSER_URL}/people?open=${encodeURIComponent(npub.trim())}`;
}
