import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { generateSecretKey, getPublicKey, nip19 } from "nostr-tools";
import { setSessionNsec, setStoredNpub } from "@tollbooth-dpyc/web";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App.tsx";

vi.mock("./lib/mcp.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./lib/mcp.ts")>();
  return {
    ...actual,
    listOffices: vi.fn(),
    listAssets: vi.fn(),
    listStaff: vi.fn(),
    listDispatches: vi.fn(),
    listWorkOrders: vi.fn(),
    listProperties: vi.fn(),
  };
});

import { listAssets, listDispatches, listOffices, listProperties, listStaff, listWorkOrders } from "./lib/mcp.ts";

const page = (rows: unknown[]) => ({ success: true, total: rows.length, limit: 20, offset: 0, rows });
const CREW_NPUB = "npub14fpd4djdjxfuwaf7quv3nu4vsq9q8ap5aldmfdtr8wsrxla4kt2swvy2jv";

function signInForTest() {
  const secret = generateSecretKey();
  setSessionNsec(nip19.nsecEncode(secret));
  setStoredNpub(nip19.npubEncode(getPublicKey(secret)));
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("foliosteward:office", "of1");
  vi.mocked(listOffices).mockResolvedValue(
    page([{ id: "of1", name: "VanZandt Family Estate", short: "VanZandt", principal: "Lonnie", place: "Addison County, VT", your_roles: ["principal"] }]) as never,
  );
  vi.mocked(listAssets).mockResolvedValue(page([{ id: "as1", office_id: "of1", category: "autos", name: "Land Rover" }]) as never);
  vi.mocked(listProperties).mockResolvedValue(page([{ id: "prp-1", office_id: "of1", name: "North pasture barn" }]) as never);
  vi.mocked(listWorkOrders).mockResolvedValue(
    page([{ id: "wo1", office_id: "of1", asset: "Boiler", task: "Service the boiler", priority: "high", status: "open" }]) as never,
  );
  vi.mocked(listStaff).mockResolvedValue(
    page([
      { id: "st1", office_id: "of1", name: "Ada Keeper", role: "Housekeeper", npub: CREW_NPUB, status: "available" },
      { id: "st2", office_id: "of1", name: "Ben Grounds", role: "Groundskeeper", npub: "", status: "available" },
    ]) as never,
  );
  vi.mocked(listDispatches).mockResolvedValue(page([]) as never);
});

async function openSteward() {
  signInForTest();
  window.history.pushState({}, "", "/steward");
  render(<App />);
  return {
    market: await screen.findByRole("region", { name: "CommissionMarket" }),
    purser: await screen.findByRole("region", { name: "Purser" }),
  };
}

describe("Steward composition cards", () => {
  it("links each asset, property, and work order to a new CommissionMarket commission with its folio ref", async () => {
    const { market } = await openSteward();
    const link = async (name: string) => (await within(market).findByRole("link", { name: `Commission for this asset: ${name}` })) as HTMLAnchorElement;

    const asset = new URL((await link("Land Rover")).href);
    expect(asset.origin + asset.pathname).toBe("https://commissionmarket.tollbooth-dpyc.com/commissions/new");
    expect(asset.searchParams.get("ref")).toBe("folio://office/of1/assets/as1");
    expect(asset.searchParams.get("title")).toBe("Work on Land Rover");

    const property = new URL((await link("North pasture barn")).href);
    expect(property.searchParams.get("ref")).toBe("folio://office/of1/properties/prp-1");
    expect(property.searchParams.get("title")).toBe("Work at North pasture barn");

    const order = new URL((await link("Service the boiler (Boiler)")).href);
    expect(order.searchParams.get("ref")).toBe("folio://office/of1/work_orders/wo1");
    expect(order.searchParams.get("title")).toBe("Service the boiler");
    expect(within(market).getAllByRole("link")).toHaveLength(3);
  });

  it("links a crew member with an npub to their row in Purser", async () => {
    const { purser } = await openSteward();
    const link = (await within(purser).findByRole("link", { name: "Fund this crew member: Ada Keeper" })) as HTMLAnchorElement;
    expect(link.href).toBe(`https://purser.tollbooth-dpyc.com/people?open=${CREW_NPUB}`);
  });

  it("disables funding for a crew member without an npub, with an (i) tip", async () => {
    const { purser } = await openSteward();
    const button = await within(purser).findByRole("button", { name: "Fund this crew member: Ben Grounds" });
    expect(button).toBeDisabled();
    expect(within(purser).queryByRole("link", { name: "Fund this crew member: Ben Grounds" })).toBeNull();
    await userEvent.click(within(purser).getByRole("button", { name: "Why Ben Grounds cannot be funded yet" }));
    expect(await screen.findByText(/Purser funds a person by their npub/)).toBeInTheDocument();
  });

  it("describes Purser as sponsoring tool use, not payroll", async () => {
    const { purser } = await openSteward();
    expect(within(purser).getByText(/Sponsor a crew member's Tollbooth tool use/)).toBeInTheDocument();
    expect(screen.queryByText(/payroll/i)).toBeNull();
  });

  it("says so when there is nothing to commission or fund", async () => {
    vi.mocked(listAssets).mockResolvedValue(page([]) as never);
    vi.mocked(listProperties).mockResolvedValue(page([]) as never);
    vi.mocked(listWorkOrders).mockResolvedValue(page([]) as never);
    vi.mocked(listStaff).mockResolvedValue(page([]) as never);
    const { market, purser } = await openSteward();
    expect(await within(market).findByText("Nothing on this folio to commission yet.")).toBeInTheDocument();
    expect(await within(purser).findByText("No crew on this folio to fund yet.")).toBeInTheDocument();
  });
});
