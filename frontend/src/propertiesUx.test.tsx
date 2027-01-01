import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { generateSecretKey, getPublicKey, nip19 } from "nostr-tools";
import { setSessionNsec, setStoredNpub } from "@tollbooth-dpyc/web";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App.tsx";
import { TagFilter } from "./components/TagFilter.tsx";
import { QUOTES } from "./lib/quotes.ts";

vi.mock("./lib/mcp.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./lib/mcp.ts")>();
  return {
    ...actual,
    listOffices: vi.fn(),
    listAssets: vi.fn(),
    listProperties: vi.fn(),
    listStaff: vi.fn(),
    listDispatches: vi.fn(),
    listWorkOrders: vi.fn(),
    listSops: vi.fn(),
    listBudgets: vi.fn(),
    listExpenses: vi.fn(),
    budgetSummary: vi.fn(),
    listOfficeMembers: vi.fn(),
    listPendingOfficeInvites: vi.fn(),
    getOfficeServices: vi.fn(),
    checkOfficeServices: vi.fn(),
    getProperty: vi.fn(),
    listPeople: vi.fn(),
    saveProperty: vi.fn(),
    saveAsset: vi.fn(),
  };
});

import {
  getProperty,
  listAssets,
  listBudgets,
  listDispatches,
  listExpenses,
  listOfficeMembers,
  listOffices,
  listPendingOfficeInvites,
  listPeople,
  listProperties,
  listSops,
  listStaff,
  listWorkOrders,
  saveAsset,
  saveProperty,
} from "./lib/mcp.ts";

const empty = { success: true, total: 0, limit: 20, offset: 0, rows: [] };

function signInForTest() {
  const secret = generateSecretKey();
  setSessionNsec(nip19.nsecEncode(secret));
  setStoredNpub(nip19.npubEncode(getPublicKey(secret)));
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((next) => {
    resolve = next;
  });
  return { promise, resolve };
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("foliosteward:office", "of1");
  localStorage.setItem("foliosteward:lens", "steward");
  window.history.pushState({}, "", "/?lens=steward");
  vi.mocked(listOffices).mockResolvedValue({
    success: true,
    total: 1,
    limit: 20,
    offset: 0,
    rows: [{ id: "of1", name: "VanZandt Family Estate", short: "VanZandt", principal: "Lonnie", place: "Vermont", your_roles: ["steward"] }],
  } as never);
  vi.mocked(listProperties).mockResolvedValue({
    ...empty,
    total: 1,
    rows: [{ id: "prp-1", office_id: "of1", name: "Primary Residence", tags: ["Property"], town: "Panton", acreage: 21.8, assessed_total: 774108 }],
    tags_in_use: [{ tag: "Property", count: 1 }],
  } as never);
  vi.mocked(listAssets).mockResolvedValue(empty as never);
  vi.mocked(listStaff).mockResolvedValue(empty as never);
  vi.mocked(listDispatches).mockResolvedValue(empty as never);
  vi.mocked(listWorkOrders).mockResolvedValue(empty as never);
  vi.mocked(listSops).mockResolvedValue(empty as never);
  vi.mocked(listBudgets).mockResolvedValue(empty as never);
  vi.mocked(listExpenses).mockResolvedValue(empty as never);
  vi.mocked(listPeople).mockResolvedValue(empty as never);
  vi.mocked(listOfficeMembers).mockResolvedValue({ success: true, members: [], total: 0, limit: 20, offset: 0 } as never);
  vi.mocked(listPendingOfficeInvites).mockResolvedValue(empty as never);
  vi.mocked(getProperty).mockResolvedValue({
    id: "prp-1",
    office_id: "of1",
    name: "Primary Residence",
    tags: ["Property"],
    town: "Panton",
  } as never);
});

describe("properties loading", () => {
  it("shows a quote scroller while the holdings lists are in flight, and no empty table", async () => {
    const properties = deferred<typeof empty>();
    const assets = deferred<typeof empty>();
    vi.mocked(listProperties).mockReturnValue(properties.promise as never);
    vi.mocked(listAssets).mockReturnValue(assets.promise as never);
    signInForTest();
    render(<App />);
    expect(await screen.findByRole("status", { name: "Reading the folio…" })).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByText(/0 total/)).not.toBeInTheDocument();
    expect(screen.queryByText("No assets yet.")).not.toBeInTheDocument();
    expect(QUOTES.some((quote) => document.body.textContent?.includes(quote.text))).toBe(true);
    properties.resolve({
      ...empty,
      total: 1,
      rows: [{ id: "prp-1", office_id: "of1", name: "Primary Residence", tags: ["Property"] }],
      tags_in_use: [{ tag: "Property", count: 1 }],
    } as never);
    assets.resolve(empty as never);
    expect(await screen.findByRole("cell", { name: "Primary Residence" })).toBeInTheDocument();
    expect(screen.queryByRole("status", { name: "Reading the folio…" })).not.toBeInTheDocument();
  });

  it("shows the honest empty state only after the load finishes", async () => {
    vi.mocked(listProperties).mockResolvedValue(empty as never);
    vi.mocked(listAssets).mockResolvedValue(empty as never);
    signInForTest();
    render(<App />);
    expect(await screen.findByText("No assets yet.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByText(/0 total/)).not.toBeInTheDocument();
  });
});

describe("properties toolbar and add", () => {
  it("keeps search, a tag field with count badges, and one Add on the Steward table", async () => {
    signInForTest();
    const user = userEvent.setup();
    render(<App />);
    expect(await screen.findByRole("cell", { name: "Primary Residence" })).toBeInTheDocument();
    const holdings = screen.getByRole("region", { name: "Assets" });
    expect(within(holdings).getByRole("searchbox", { name: "Search assets" })).toBeInTheDocument();
    await user.click(within(holdings).getByRole("combobox", { name: "Filter by tag" }));
    const chip = within(holdings).getByRole("option");
    expect(chip).toHaveTextContent("#Property");
    expect(chip.querySelector(".chip-count")).toHaveTextContent("1");
    expect(within(holdings).getByRole("button", { name: "Add asset" })).toBeInTheDocument();
    expect(within(holdings).queryByRole("button", { name: "Add property" })).not.toBeInTheDocument();
    expect(within(holdings).queryByRole("button", { name: "Add" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Office services" })).not.toBeInTheDocument();
    expect(holdings.querySelector("table")).not.toBeNull();
    expect(screen.getByText(/1 total/)).toBeInTheDocument();
  });

  it("reveals property fields only after #Property is chosen, then saves a property", async () => {
    vi.mocked(saveProperty).mockResolvedValue({
      success: true,
      property: { id: "prp-2", office_id: "of1", name: "North barn", tags: ["Property"] },
    } as never);
    const user = userEvent.setup();
    signInForTest();
    render(<App />);
    expect(await screen.findByRole("cell", { name: "Primary Residence" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add asset" }));
    const dialog = screen.getByRole("dialog", { name: "Add asset" });
    expect(within(dialog).queryByLabelText("Address")).not.toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Save asset" })).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "#Property" }));
    expect(within(dialog).getByLabelText("Address")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Parcel id")).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText("Name"), "North barn");
    await user.click(within(dialog).getByRole("button", { name: "Save property" }));
    expect(saveProperty).toHaveBeenCalledWith(expect.objectContaining({ name: "North barn", tags: "Property" }));
  });

  it("saves an asset from the same Add dialog when #Property is not chosen", async () => {
    vi.mocked(saveAsset).mockResolvedValue({
      success: true,
      asset: { id: "ast-2", office_id: "of1", name: "Field jeep", tags: ["Vehicle"] },
    } as never);
    const user = userEvent.setup();
    signInForTest();
    render(<App />);
    expect(await screen.findByRole("cell", { name: "Primary Residence" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add asset" }));
    const dialog = screen.getByRole("dialog", { name: "Add asset" });
    await user.type(within(dialog).getByLabelText("Name"), "Field jeep");
    await user.click(within(dialog).getByRole("button", { name: "#Vehicle" }));
    await user.click(within(dialog).getByRole("button", { name: "Save asset" }));
    expect(saveAsset).toHaveBeenCalledWith(expect.objectContaining({ name: "Field jeep", tags: "Vehicle" }));
  });
});

describe("principal gallery filter", () => {
  it("filters the Principal gallery from a dropdown that stays open", async () => {
    localStorage.setItem("foliosteward:lens", "principal");
    window.history.pushState({}, "", "/");
    signInForTest();
    render(<App />);
    expect(await screen.findByRole("button", { name: "Primary Residence" })).toBeInTheDocument();
    const user = userEvent.setup();
    expect(screen.queryByRole("checkbox", { name: "#Property, 1" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Filter by tag" }));
    await user.click(screen.getByRole("checkbox", { name: "#Property, 1" }));
    await waitFor(() => expect(vi.mocked(listProperties)).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ tags: "Property" })));
    expect(screen.getByRole("checkbox", { name: "#Property, 1" })).toBeChecked();
    expect(screen.getByRole("button", { name: "Primary Residence" })).toBeInTheDocument();
  });
});

describe("tag filter chips", () => {
  it("renders the tag and the count as separate pieces", () => {
    render(
      <TagFilter
        tags={[{ tag: "Property", count: 1 }]}
        selected={[]}
        match="all"
        onSelected={() => undefined}
        onMatch={() => undefined}
      />,
    );
    const chip = screen.getByRole("button", { name: "#Property, 1" });
    expect(chip).toHaveTextContent("#Property");
    expect(chip.querySelector(".chip-count")).toHaveTextContent("1");
  });
});
