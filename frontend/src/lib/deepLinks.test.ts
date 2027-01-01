import { describe, expect, it } from "vitest";
import { COMMISSION_MARKET_URL, PURSER_URL, commissionForAssetHref, folioRef, fundCrewMemberHref, newCommissionHref } from "./deepLinks.ts";

describe("folio deep links", () => {
  it("names a record by the folio ref grammar", () => {
    expect(folioRef("of1", "property", "prp-1")).toBe("folio://office/of1/property/prp-1");
  });

  it("names the whole office as the source of a commission that is for no one record", () => {
    const url = new URL(newCommissionHref("of1"));
    expect(url.origin + url.pathname).toBe(`${COMMISSION_MARKET_URL}/commissions/new`);
    expect([...url.searchParams]).toEqual([["ref", "folio://office/of1"]]);
  });

  it("opens CommissionMarket's new commission with the ref and title, URL-encoded, and no project", () => {
    const href = commissionForAssetHref({ officeId: "of1", kind: "property", id: "prp-1", title: "Work at North barn & shed" });
    const url = new URL(href);
    expect(url.origin).toBe(COMMISSION_MARKET_URL);
    expect(url.pathname).toBe("/commissions/new");
    expect(href).toContain("ref=folio%3A%2F%2Foffice%2Fof1%2Fproperty%2Fprp-1");
    expect(href).toContain("title=Work+at+North+barn+%26+shed");
    expect(url.searchParams.get("ref")).toBe("folio://office/of1/property/prp-1");
    expect(url.searchParams.get("title")).toBe("Work at North barn & shed");
    expect(url.searchParams.has("project")).toBe(false);
  });

  it("leaves out an empty title", () => {
    const url = new URL(commissionForAssetHref({ officeId: "of1", kind: "asset", id: "a1", title: "  " }));
    expect(url.searchParams.has("title")).toBe(false);
    expect(url.searchParams.get("ref")).toBe("folio://office/of1/asset/a1");
  });

  it("opens Purser's People page at the crew member's row, by npub", () => {
    const npub = "npub14fpd4djdjxfuwaf7quv3nu4vsq9q8ap5aldmfdtr8wsrxla4kt2swvy2jv";
    expect(fundCrewMemberHref(` ${npub} `)).toBe(`${PURSER_URL}/people?open=${npub}`);
  });
});
