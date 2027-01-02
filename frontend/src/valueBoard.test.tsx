import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./lib/mcp.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./lib/mcp.ts")>()),
  listValuations: vi.fn(),
}));

import { ValueBoard } from "./components/ValueBoard.tsx";
import type { SavedParcelProperty } from "./data/parcels.ts";
import { queryClient } from "./lib/folioQuery.ts";
import { listValuations, type LiveValuation } from "./lib/mcp.ts";
import { basisOf, ebaySoldUrl, priceScale, zillowUrl } from "./lib/valueBoard.ts";

const house = (extra: Partial<SavedParcelProperty> = {}) => ({
  id: "p1", officeId: "of1", name: "Mill House", address: "12 MILL LANE", town: "Ashcombe", state: "VT",
  assessed_total: 800000, assessed_land: 200000, assessed_improvements: 600000, assessed_year: 2025, ...extra,
}) as SavedParcelProperty;

const value = (extra: Partial<LiveValuation> = {}): LiveValuation => ({
  id: "v1", office_id: "of1", subject_ref: "folio://office/of1/property/p1", value_usd: 1000000, kind: "market_estimate",
  source: "Recorded sales", as_of: "2026-12-01", low_usd: 900000, high_usd: 1100000,
  comparables: [
    { label: "Orchard Road", price_usd: 950000, basis: "sold", on: "2026-10-09", detail: "9 acres", source: "State transfers", url: "https://example.com/1" },
    { label: "Lake Street", price_usd: 1200000, basis: "asking" },
  ],
  ...extra,
});

const answer = (...rows: LiveValuation[]) => vi.mocked(listValuations).mockResolvedValue({ success: true, total: rows.length, limit: 20, offset: 0, rows } as never);

beforeEach(() => queryClient.clear());

describe("the Value board", () => {
  it("leads with the estimate, its range, and the sales it rests on", async () => {
    answer(value(), value({ id: "v0", kind: "assessed", value_usd: 800000, as_of: "2025-01-01", comparables: null }));
    const user = userEvent.setup();
    render(<ValueBoard row={house({ estimated_value_usd: 1000000 })} canWrite />);
    expect(await screen.findByText("$900,000 to $1,100,000")).toBeInTheDocument();
    expect(screen.getByText("$1,000,000")).toBeInTheDocument();
    expect(screen.getByText("estimate 25% above")).toBeInTheDocument();
    const list = screen.getByRole("region", { name: "Comparables" });
    expect(within(list).getByText("Sold October 2026 · 9 acres")).toBeInTheDocument();
    expect(within(list).getByRole("link", { name: "State transfers" })).toHaveAttribute("rel", "noopener noreferrer");
    await user.hover(screen.getByRole("button", { name: /^Lake Street, \$1,200,000, Asking/ }));
    expect(screen.getAllByText("Lake Street")).toHaveLength(2); // the row, and the label over its mark
    // The assessment is on the plate already, so it is not listed again as an earlier value.
    expect(screen.queryByRole("region", { name: "Earlier values" })).not.toBeInTheDocument();
    expect(screen.queryByText("What would it sell for?")).not.toBeInTheDocument();
  });

  it("offers the request for an agent when only an assessment is known", async () => {
    answer(value({ kind: "assessed", value_usd: 800000, comparables: null }));
    render(<ValueBoard row={house()} canWrite />);
    expect(screen.getByText("Assessed value")).toBeInTheDocument();
    expect(screen.getByText("2025 Grand List · Ashcombe")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Copy the request for your agent" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Zillow/ })).toHaveAttribute("href", "https://www.zillow.com/homes/12-Mill-Lane-Ashcombe-VT_rb/");
  });

  it("does not lend an edited figure the range and sales of another", () => {
    expect(basisOf([value()], 1300000)).toBeNull();
    expect(basisOf([value()], undefined)?.id).toBe("v1");
    expect(basisOf([value({ kind: "assessed" })], undefined)).toBeNull();
  });

  it("places every price inside the line", () => {
    const scale = priceScale(value())!;
    expect([scale.from, scale.to]).toEqual([900000, 1200000]);
    for (const at of [scale.value, ...scale.marks.map((mark) => mark.at)]) expect(at).toBeGreaterThanOrEqual(2);
    expect(scale.marks[1].at).toBe(98);
    expect(priceScale(value({ low_usd: null, high_usd: null, comparables: null }))).toBeNull();
  });

  it("writes links a person can open", () => {
    expect(zillowUrl("1 A St., Town, VT")).toBe("https://www.zillow.com/homes/1-A-St-Town-VT_rb/");
    expect(ebaySoldUrl("Kubota B2601 & loader")).toContain("_nkw=Kubota+B2601+%26+loader&LH_Sold=1");
  });
});
