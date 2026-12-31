import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { generateSecretKey, getPublicKey, nip19 } from "nostr-tools";
import { setSessionNsec, setStoredNpub } from "@tollbooth-dpyc/web";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App.tsx";
import { FolioError } from "./lib/mcp.ts";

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
    listOfficeMembers: vi.fn(),
    listPendingOfficeInvites: vi.fn(),
    listTeams: vi.fn(),
    listTeamMembers: vi.fn(),
    propertySite: vi.fn(),
    propertyHomeStatus: vi.fn(),
    propertyWeather: vi.fn(),
    residenceStatus: vi.fn(),
    listMyHomes: vi.fn(),
    listCommissions: vi.fn(),
    memberPurser: vi.fn(),
    locateProperty: vi.fn(),
  };
});

import {
  listAssets,
  listCommissions,
  listDispatches,
  listMyHomes,
  listOfficeMembers,
  listOffices,
  listPendingOfficeInvites,
  listProperties,
  listStaff,
  listTeamMembers,
  listTeams,
  listWorkOrders,
  memberPurser,
  propertyHomeStatus,
  propertySite,
  propertyWeather,
  residenceStatus,
} from "./lib/mcp.ts";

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
  vi.mocked(listAssets).mockResolvedValue(page([]) as never);
  vi.mocked(listStaff).mockResolvedValue(page([{ id: "st1", office_id: "of1", name: "Lee", role: "House", npub: CREW_NPUB, status: "available" }]) as never);
  vi.mocked(listDispatches).mockResolvedValue(page([]) as never);
  vi.mocked(listWorkOrders).mockResolvedValue(page([]) as never);
  vi.mocked(listProperties).mockResolvedValue(
    page([{ id: "prp-1", office_id: "of1", name: "Farmhouse", parcel_id: "SPAN-1", acreage: 12.5 }]) as never,
  );
  vi.mocked(listPendingOfficeInvites).mockResolvedValue(page([]) as never);
  vi.mocked(listOfficeMembers).mockResolvedValue({ success: true, members: [], total: 0, limit: 20, offset: 0 } as never);
  vi.mocked(listTeams).mockResolvedValue(
    page([
      { team_id: "of1:crew", office_id: "of1", label: "crew", name: "crew", member_count: 1 },
      { team_id: "of1:family", office_id: "of1", label: "family", name: "family", member_count: 1 },
      { team_id: "of1:craftsmen", office_id: "of1", label: "craftsmen", name: "craftsmen", member_count: 0 },
      { team_id: "of1:advisors", office_id: "of1", label: "advisors", name: "advisors", member_count: 0 },
    ]) as never,
  );
  vi.mocked(listTeamMembers).mockResolvedValue({
    success: true, total: 1, limit: 20, offset: 0,
    rows: [{ member_npub: CREW_NPUB, role: "staff", status: "active", capabilities: ["act", "view"] }],
    members: [{ member_npub: CREW_NPUB, role: "staff", status: "active", capabilities: ["act", "view"] }],
  } as never);
  vi.mocked(propertySite).mockResolvedValue({
    success: true, property_id: "prp-1", ref: "folio://office/of1/property/prp-1",
    parcel: { parcel_id: "SPAN-1", acreage: 12.5 }, terrain: { source: "USGS 3DEP" },
    soil: { drainage: "well drained" }, climate: { ok: true }, errors: {},
  });
  vi.mocked(propertyHomeStatus).mockResolvedValue({ success: true, property_id: "prp-1", linked: false });
  vi.mocked(propertyWeather).mockResolvedValue({ success: true, readings: [] });
  vi.mocked(residenceStatus).mockResolvedValue({ success: true, linked: false });
  vi.mocked(listMyHomes).mockResolvedValue({ success: true, total: 0, limit: 20, offset: 0, rows: [], homes: [] });
  vi.mocked(listCommissions).mockResolvedValue({ success: true, total: 0, limit: 20, offset: 0, rows: [] });
  vi.mocked(memberPurser).mockResolvedValue({
    success: true, member_npub: CREW_NPUB, href: `https://purser.tollbooth-dpyc.com/people?open=${CREW_NPUB}`,
    sponsored: true, org_name: "Ashcombe", moves_sats: false,
  });
});

describe("teams and integrations", () => {
  it("shows labeled teams and members", async () => {
    signInForTest();
    window.history.pushState({}, "", "/people");
    render(<App />);
    expect(await screen.findByRole("button", { name: "Crew" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Craftsmen" })).toBeTruthy();
  });

  it("shows an honest empty team", async () => {
    vi.mocked(listTeamMembers).mockResolvedValue({ success: true, total: 0, limit: 20, offset: 0, rows: [], members: [] } as never);
    signInForTest();
    window.history.pushState({}, "", "/people");
    render(<App />);
    expect(await screen.findByRole("heading", { name: "People" })).toBeTruthy();
  });

  it("shows GoodEarth site data on a property", async () => {
    signInForTest();
    window.history.pushState({}, "", "/?lens=steward");
    render(<App />);
    expect(await screen.findByRole("heading", { level: 1, name: "Properties" })).toBeTruthy();
    await userEvent.click(await screen.findByRole("button", { name: "View" }));
    expect(await screen.findByText("well drained")).toBeTruthy();
    expect(screen.getAllByText("SPAN-1").length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole("button", { name: /Commissions|Load commissions|Add commission/ }));
    expect(await screen.findByRole("link", { name: "Commission work" })).toBeTruthy();
  });

  it("shows an honest empty residence when no home is linked", async () => {
    signInForTest();
    window.history.pushState({}, "", "/?lens=steward");
    render(<App />);
    expect(await screen.findByRole("heading", { level: 1, name: "Properties" })).toBeTruthy();
    await userEvent.click(await screen.findByRole("button", { name: "View" }));
    expect(await screen.findByText("No home is linked to this residence yet.")).toBeTruthy();
  });

  it("shows HomeData home status and Stale for late publishing", async () => {
    vi.mocked(residenceStatus).mockResolvedValue({
      success: true, linked: true, home: "Farmhouse", home_id: "home-1", role: "owner", publishing: "late", publishing_label: "Stale",
      last_snapshot_at: "2026-12-28T23:20:00Z",
      summary: { devices: 2, reachable: 1, unreachable: 1, battery_low: 1, attention: [{ accessory: "Barn Door", room: "Barn", flags: ["unreachable"] }] },
    });
    signInForTest();
    window.history.pushState({}, "", "/?lens=steward");
    render(<App />);
    expect(await screen.findByRole("heading", { level: 1, name: "Properties" })).toBeTruthy();
    await userEvent.click(await screen.findByRole("button", { name: "View" }));
    expect(await screen.findByText(/Stale/)).toBeTruthy();
    await userEvent.click(document.querySelector('[data-tile="home"]') as HTMLElement);
    expect((await screen.findAllByText(/Barn Door/)).length).toBeGreaterThan(0);
  });

  it("hides attention from a reader", async () => {
    vi.mocked(residenceStatus).mockResolvedValue({
      success: true, linked: true, home: "Farmhouse", role: "reader", publishing: "live", publishing_label: "Live",
      summary: { devices: 2, reachable: 1, unreachable: 1, battery_low: 0 },
    });
    signInForTest();
    window.history.pushState({}, "", "/?lens=steward");
    render(<App />);
    expect(await screen.findByRole("heading", { level: 1, name: "Properties" })).toBeTruthy();
    await userEvent.click(await screen.findByRole("button", { name: "View" }));
    expect(await screen.findByText(/Live|HomeData live/)).toBeTruthy();
    expect(screen.queryByText(/Barn Door/)).toBeNull();
  });

  it("says HomeData is not available when the residence read fails", async () => {
    vi.mocked(residenceStatus).mockRejectedValue(new FolioError("homedata_unavailable", "HomeData is not available. Try later."));
    signInForTest();
    window.history.pushState({}, "", "/?lens=steward");
    render(<App />);
    expect(await screen.findByRole("heading", { level: 1, name: "Properties" })).toBeTruthy();
    await userEvent.click(await screen.findByRole("button", { name: "View" }));
    expect(await screen.findByText("HomeData is not available. Try later.")).toBeTruthy();
  });

  it("keeps crew funding on the Purser card", async () => {
    signInForTest();
    window.history.pushState({}, "", "/folio/purser?lens=steward");
    render(<App />);
    expect(await screen.findByRole("region", { name: "Purser" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "People" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Fund" })).toBeNull();
  });
});
