import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { generateSecretKey, getPublicKey, nip19 } from "nostr-tools";
import { setSessionNsec, setStoredNpub } from "@tollbooth-dpyc/web";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App.tsx";
import { setPriceModelForTest } from "./lib/usePriceSignals.ts";
import { longDay, todayIso } from "./lib/assetCalendar.ts";

vi.mock("./lib/mcp.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./lib/mcp.ts")>();
  return {
    ...actual,
    listOffices: vi.fn(), listAssets: vi.fn(), listProperties: vi.fn(), getProperty: vi.fn(),
    propertyWeather: vi.fn(), propertySite: vi.fn(), residenceStatus: vi.fn(), listBookings: vi.fn(),
    listWorkOrders: vi.fn(), listSops: vi.fn(), listServiceRecords: vi.fn(), listPolicies: vi.fn(), listDocuments: vi.fn(), saveProperty: vi.fn(),
    listPeople: vi.fn(),
  };
});
vi.mock("./components/LocationMap.tsx", () => ({ LocationMap: () => <div>Property map</div> }));

import {
  FolioError, getProperty, listAssets, listBookings, listDocuments, listOffices, listPeople, listPolicies, listProperties, listServiceRecords, listSops,
  listWorkOrders, propertySite, propertyWeather, residenceStatus, saveProperty,
} from "./lib/mcp.ts";

const page = (rows: unknown[] = []) => ({ success: true, total: rows.length, limit: 100, offset: 0, rows }) as never;
const manor = {
  id: "prp-1", office_id: "of1", name: "Primary Residence", town: "Woodstock", state: "VT", tags: ["Property"],
  goodearth_plot_id: "plot-1", estimated_value_usd: 4850000, valuation_as_of: "2027-03-01",
  assessed_land: 1140000, assessed_improvements: 3190000, assessed_total: 4330000, assessed_year: 2026,
};
const today = todayIso();
const day = () => screen.getByRole("button", { name: new RegExp(`^${longDay(today)}, today`) });

function prices(sats: number) {
  setPriceModelForTest({
    status: "ok",
    tools: ["list_bookings", "list_work_orders", "list_sops", "list_service_records", "list_policies"].map((name) => ({
      tool_id: name, tool_name: `foliosteward_${name}`, price_sats: sats, category: "read", intent: "", priced: true,
    })),
  });
}

function office(role: string) {
  vi.mocked(listOffices).mockResolvedValue(page([{ id: "of1", name: "Estate", short: "Estate", principal: "P", place: "VT", your_roles: [role] }]));
}

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  prices(0);
  office("principal");
  vi.mocked(listAssets).mockResolvedValue(page());
  vi.mocked(listPeople).mockResolvedValue(page());
  vi.mocked(listProperties).mockResolvedValue(page([manor]));
  vi.mocked(getProperty).mockResolvedValue(manor as never);
  vi.mocked(propertySite).mockResolvedValue({ success: true, property_id: "prp-1", ref: "", parcel: {}, terrain: null, soil: null, climate: null, plot_id: "", linked: false, errors: {} } as never);
  vi.mocked(propertyWeather).mockResolvedValue({
    success: true, station: { station_id: "s", name: "Garden mast" },
    readings: [{ sensor_kind: "air_temperature", quantity: 20, unit: "C" }],
  });
  vi.mocked(residenceStatus).mockResolvedValue({
    success: true, linked: true, publishing: "live", last_snapshot_at: new Date().toISOString(),
    summary: { devices: 42, reachable: 42, unreachable: 0, battery_low: 0, states: { leak: { active: 0, sensors: 2 } } },
  });
  vi.mocked(listBookings).mockResolvedValue(page([{
    id: "bk", office_id: "of1", subject_ref: "folio://office/of1/property/prp-1", starts_on: today, ends_on: today,
    holder_name: "Eleanor and James", kind: "guest", status: "confirmed",
  }]));
  vi.mocked(listWorkOrders).mockResolvedValue(page());
  vi.mocked(listSops).mockResolvedValue(page());
  vi.mocked(listServiceRecords).mockResolvedValue(page());
  vi.mocked(listPolicies).mockResolvedValue(page());
  vi.mocked(listDocuments).mockResolvedValue(page());
});

async function openManor() {
  return openAsset("Primary Residence");
}

async function openAsset(name: string) {
  const secret = generateSecretKey();
  setSessionNsec(nip19.nsecEncode(secret));
  setStoredNpub(nip19.npubEncode(getPublicKey(secret)));
  window.history.pushState({}, "", "/");
  const user = userEvent.setup();
  render(<App />);
  await user.click(await screen.findByRole("button", { name }));
  await screen.findByRole("heading", { name });
  return user;
}

describe("asset spread on the Principal lens", () => {
  it("shows the few facts and reads no document or full record until asked", async () => {
    const user = await openManor();
    expect(await screen.findByRole("button", { name: /All is well/ })).toBeInTheDocument();
    const plot = screen.getByRole("link", { name: /Woodstock, VT. Opens its GoodEarth plot/ });
    expect(plot).toHaveAttribute("rel", "noopener noreferrer");
    expect(plot).toHaveAttribute("href", "https://goodearth.tollbooth-dpyc.com/#/plots?block=plot-1");
    expect(screen.getByRole("button", { name: /\$4,850,000.*Estimated value, March 2027/ })).toBeInTheDocument();
    expect(await screen.findByText("Eleanor and James")).toBeInTheDocument();
    expect(screen.queryByText("Valuation")).not.toBeInTheDocument();
    expect(listDocuments).not.toHaveBeenCalled();
    expect(propertySite).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Open the full record" }));
    expect(await screen.findByText("Valuation")).toBeInTheDocument();
    expect(propertyWeather).toHaveBeenCalledTimes(1);
    expect(residenceStatus).toHaveBeenCalledTimes(1);
  });

  it("opens a day, and gives focus back when the card closes", async () => {
    const user = await openManor();
    await screen.findByText("Eleanor and James");
    await user.click(day());
    const card = screen.getByRole("dialog", { name: "Eleanor and James" });
    expect(within(card).getByText("Guest stay")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(day()).toHaveFocus();
  });

  it("names the latest and next upkeep beneath the photo in place of a legend", async () => {
    vi.mocked(listWorkOrders).mockResolvedValue(page([{ id: "w", office_id: "of1", task: "Boiler service", asset: "Primary Residence", due: today, status: "open" }]));
    vi.mocked(listSops).mockResolvedValue(page([{
      id: "s", office_id: "of1", subject_ref: "folio://office/of1/property/prp-1", title: "Chimney sweep", category: "other", cadence: "annual", last_completed_at: "2020-12-12",
    }]));
    const user = await openManor();
    const care = await screen.findByRole("button", { name: /Chimney sweep.*Last cared for December 12, 2020.*Next, Boiler service, today/ });
    expect(screen.queryByText("Reserved")).not.toBeInTheDocument();
    await user.click(care);
    expect(screen.getByRole("dialog", { name: "Upkeep" })).toHaveTextContent(/Done.*Chimney sweep.*Ahead.*Boiler service/);
  });

  it("counts a service record as the latest care", async () => {
    vi.mocked(listServiceRecords).mockResolvedValue(page([{
      id: "v", office_id: "of1", subject_ref: "folio://office/of1/property/prp-1", title: "Well pump repair", serviced_on: "2021-04-02",
    }]));
    await openManor();
    expect(await screen.findByRole("button", { name: /Well pump repair.*Last cared for April 2, 2021/ })).toBeInTheDocument();
  });

  it("names a machine's implements on its page, with its insurance and purchase", async () => {
    vi.mocked(listProperties).mockResolvedValue(page());
    vi.mocked(listAssets).mockResolvedValue(page([
      { id: "a1", office_id: "of1", name: "Field tractor", category: "", tags: ["tractor"], purchased_on: "2018-08-29", purchase_price_usd: 18000, seller_name: "Village Tractors" },
      { id: "a2", office_id: "of1", name: "Mower deck", category: "", tags: ["implement"], parent_asset_id: "a1" },
    ]));
    vi.mocked(listPolicies).mockResolvedValue(page([{
      id: "p1", office_id: "of1", policy_number: "P-1", coverage: "physical_damage", carrier: "Sample Mutual", effective_on: "2020-01-01", expires_on: "2099-01-27", vendor_name: "Sample Agency",
    }]));
    const user = await openAsset("Field tractor");
    expect(screen.queryByRole("button", { name: "Mower deck" })).not.toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: /Insured until.*January 27, 2099/ }));
    expect(screen.getByRole("dialog", { name: "Insurance" })).toHaveTextContent(/Sample Mutual.*Physical damage.*Sample Agency/);
    await user.click(screen.getByRole("button", { name: /Value not recorded/ }));
    expect(screen.getByRole("dialog", { name: "Value" })).toHaveTextContent(/August 29, 2018.*\$18,000.*Village Tractors/);
    await user.click(screen.getByRole("button", { name: /Kept with it/ }));
    await user.click(screen.getByRole("button", { name: "Mower deck" }));
    expect(await screen.findByRole("heading", { name: "Mower deck" })).toBeInTheDocument();
  });

  it("says so plainly when no upkeep is on record", async () => {
    await openManor();
    expect(await screen.findByText("No upkeep on record yet")).toBeInTheDocument();
  });

  it("offers to reserve a free day with the date filled in", async () => {
    vi.mocked(listBookings).mockResolvedValue(page());
    const user = await openManor();
    await screen.findByText("Nothing planned ahead");
    await user.click(day());
    await user.click(screen.getByRole("button", { name: "Reserve this day" }));
    expect(screen.getByLabelText("Start")).toHaveValue(today);
  });

  it("does not call a day free when the calendar could not be read", async () => {
    vi.mocked(listWorkOrders).mockRejectedValue(new FolioError("refused", "No"));
    vi.mocked(listBookings).mockResolvedValue(page());
    const user = await openManor();
    expect(await screen.findByText(/Maintenance could not be read/)).toBeInTheDocument();
    await user.click(day());
    expect(screen.getByRole("dialog")).toHaveTextContent("may not be free");
    expect(screen.queryByRole("button", { name: "Reserve this day" })).not.toBeInTheDocument();
  });

  it("waits to be asked when reading the calendar costs credits", async () => {
    prices(5);
    const user = await openManor();
    await screen.findByRole("button", { name: /All is well/ });
    expect(listBookings).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Show reservations and maintenance" }));
    expect(await screen.findByText("Eleanor and James")).toBeInTheDocument();
    expect(listBookings).toHaveBeenCalledTimes(1);

    // Coming back finds the calendar already read, so it is not offered again.
    await user.click(screen.getByRole("button", { name: /All assets/ }));
    await user.click(await screen.findByRole("button", { name: "Primary Residence" }));
    expect(await screen.findByText("Eleanor and James")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Show reservations and maintenance" })).not.toBeInTheDocument();
    expect(listBookings).toHaveBeenCalledTimes(1);
  });

  it("writes a guest's name from public records as a person would, with the kind of stay", async () => {
    vi.mocked(listBookings).mockResolvedValue(page([{
      id: "bk", office_id: "of1", subject_ref: "folio://office/of1/property/prp-1", starts_on: today, ends_on: today,
      holder_name: "DOE III JOHN Q", kind: "family_stay", status: "confirmed", purpose: "New Year",
    }]));
    await openManor();
    expect(await screen.findByRole("button", { name: /^John Q. Doe III.*Today, .*Family stay, New Year$/ })).toBeInTheDocument();
  });

  it("opens the newest tax document from the value", async () => {
    vi.mocked(listDocuments).mockResolvedValue(page([
      { id: "d1", office_id: "of1", title: "2025 bill", filename: "a.pdf", category: "tax", folder_path: "", file_url: "https://example.com/a.pdf", created_at: "2025-08-01" },
      { id: "d2", office_id: "of1", title: "2026 bill", filename: "b.pdf", category: "tax", folder_path: "", file_url: "https://example.com/b.pdf", created_at: "2026-08-01" },
    ]));
    const user = await openManor();
    await user.click(screen.getByRole("button", { name: /\$4,850,000/ }));
    const card = screen.getByRole("dialog", { name: "Tax assessment" });
    expect(within(card).getByText("$4,330,000")).toBeInTheDocument();
    expect(await within(card).findByRole("link", { name: "Open 2026 bill" })).toHaveAttribute("href", "https://example.com/b.pdf");
    expect(listDocuments).toHaveBeenCalledWith("of1", expect.objectContaining({ category: "tax" }));
  });

  it("renames by press and hold, and not by a short press", async () => {
    vi.mocked(saveProperty).mockResolvedValue({ success: true, property: { ...manor, name: "The Manor" } } as never);
    const user = await openManor();
    const title = screen.getByRole("heading", { name: "Primary Residence" });
    fireEvent.pointerDown(title, { button: 0 });
    fireEvent.pointerUp(title);
    await new Promise((done) => setTimeout(done, 650));
    expect(screen.queryByLabelText("Name of this asset")).not.toBeInTheDocument();

    fireEvent.pointerDown(title, { button: 0 });
    const field = await screen.findByLabelText("Name of this asset", {}, { timeout: 1500 });
    await user.clear(field);
    await user.type(field, "The Manor{Enter}");
    expect(await screen.findByRole("heading", { name: "The Manor" })).toBeInTheDocument();
    expect(saveProperty).toHaveBeenCalledWith({ office_id: "of1", property_id: "prp-1", name: "The Manor" });
    await user.click(screen.getByRole("button", { name: /All assets/ }));
    expect(await screen.findByRole("button", { name: "The Manor" })).toBeInTheDocument();
  });

  it("moves through the carousel by swipe or button, and stops at either end", async () => {
    const lodge = { ...manor, id: "prp-2", name: "Lake Lodge" };
    vi.mocked(listProperties).mockResolvedValue(page([manor, lodge]));
    vi.mocked(listAssets).mockResolvedValue(page([{ id: "a1", office_id: "of1", name: "Tractor", category: "auto", tags: ["Tractor"] }]));
    const user = await openManor();
    const swipe = (by: [number, number], on: Element = screen.getByRole("region", { name: "About this asset" })) => {
      const at = (x: number, y: number) => ({ touches: [{ clientX: x, clientY: y }] });
      fireEvent.touchStart(on, at(300, 300));
      fireEvent.touchMove(on, at(300 + by[0] / 2, 300 + by[1] / 2));
      fireEvent.touchMove(on, at(300 + by[0], 300 + by[1]));
      fireEvent.touchEnd(on, { touches: [] });
    };
    expect(screen.getByText("1 of 3", { exact: false })).toBeInTheDocument();
    swipe([120, 0]);
    swipe([-60, -200]);
    expect(screen.getByRole("heading", { name: "Primary Residence" })).toBeInTheDocument();

    vi.mocked(getProperty).mockClear();
    vi.mocked(getProperty).mockResolvedValue(lodge as never);
    swipe([-120, 10]);
    expect(await screen.findByRole("heading", { name: "Lake Lodge" })).toBeInTheDocument();
    await user.click(day());
    swipe([-120, 0], screen.getByRole("dialog"));
    expect(screen.getByRole("heading", { name: "Lake Lodge" })).toBeInTheDocument();

    const next = screen.getByRole("button", { name: "Next asset, Tractor" });
    await user.click(next);
    expect(screen.getByRole("heading", { name: "Tractor" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next asset" })).toHaveFocus();
    swipe([-120, 0]);
    expect(screen.getByRole("heading", { name: "Tractor" })).toBeInTheDocument();
    swipe([120, 0]);
    expect(screen.getByRole("heading", { name: "Lake Lodge" })).toBeInTheDocument();
    expect(getProperty).toHaveBeenCalledTimes(1);
  });

  it("gives every implement its own card, just after the asset it is kept with", async () => {
    vi.mocked(listAssets).mockResolvedValue(page([
      { id: "a2", office_id: "of1", name: "Mower deck", category: "auto", tags: ["Implement"], parent_asset_id: "a1" },
      { id: "a3", office_id: "of1", name: "Launch", category: "yacht", tags: [] },
      { id: "a1", office_id: "of1", name: "Tractor", category: "auto", tags: ["Tractor"] },
    ]));
    const user = await openManor();
    await user.click(screen.getByRole("button", { name: "All assets" }));
    const cards = () => [...document.querySelectorAll(".trophy-carousel > *")].map((card) => card.getAttribute("aria-label"));
    await waitFor(() => expect(cards()).toEqual(["Primary Residence", "Launch", "Tractor", "Mower deck"]));
    await user.type(screen.getByRole("searchbox", { name: "Search assets" }), "implement{Enter}");
    await waitFor(() => expect(cards()).toEqual(["Mower deck"]));
  });

  it("steps out from an implement to the asset it is kept with, and on to the one after", async () => {
    vi.mocked(listAssets).mockResolvedValue(page([
      { id: "a1", office_id: "of1", name: "Tractor", category: "auto", tags: ["Tractor"] },
      { id: "a2", office_id: "of1", name: "Mower deck", category: "auto", tags: [], parent_asset_id: "a1" },
      { id: "a3", office_id: "of1", name: "Launch", category: "yacht", tags: [] },
    ]));
    const user = await openManor();
    await user.click(screen.getByRole("button", { name: "Next asset, Tractor" }));
    await user.click(await screen.findByRole("button", { name: /Kept with it/ }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Mower deck" }));
    expect(screen.getByRole("heading", { name: "Mower deck" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next asset, Launch" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Previous asset, Tractor" }));
    expect(screen.getByRole("heading", { name: "Tractor" })).toBeInTheDocument();
  });

  it("keeps the typed name when the save fails", async () => {
    vi.mocked(saveProperty).mockRejectedValue(new FolioError("refused", "Not allowed"));
    const user = await openManor();
    await user.click(screen.getByRole("button", { name: "Rename this asset" }));
    await user.type(screen.getByLabelText("Name of this asset"), " II{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("The name could not be saved.");
    expect(screen.getByLabelText("Name of this asset")).toHaveValue("Primary Residence II");
  });

  it("gives an advisor nothing to rename", async () => {
    office("advisor");
    await openManor();
    await waitFor(() => expect(listBookings).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: "Rename this asset" })).not.toBeInTheDocument();
  });

  it("says plainly when nothing is connected", async () => {
    vi.mocked(residenceStatus).mockResolvedValue({ success: true, linked: false });
    vi.mocked(propertyWeather).mockRejectedValue(new FolioError("", "This property has no FieldData station. Link one with link_property_station."));
    await openManor();
    expect(await screen.findByRole("button", { name: /Not connected/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Outdoors/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Indoors/ })).not.toBeInTheDocument();
  });

  it("shows the property again after a visit to the Steward lens", async () => {
    const user = await openManor();
    await user.click(screen.getByRole("button", { name: "Steward" }));
    expect(await screen.findByRole("cell", { name: "Primary Residence" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Principal" }));
    expect(await screen.findByRole("button", { name: "Primary Residence" })).toBeInTheDocument();
  });
});
