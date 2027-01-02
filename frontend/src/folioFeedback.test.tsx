import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { generateSecretKey, getPublicKey, nip19 } from "nostr-tools";
import { setSessionNsec, setStoredNpub } from "@tollbooth-dpyc/web";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App.tsx";
import { toolName } from "./pages/Profile.tsx";
import { serviceIdentityProblem } from "./components/ConnectedServices.tsx";
import type { ParcelCandidate } from "./data/parcels.ts";

vi.mock("./lib/mcp.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./lib/mcp.ts")>();
  return {
    ...actual,
    listOffices: vi.fn(),
    listAssets: vi.fn(),
    listStaff: vi.fn(),
    listTasks: vi.fn(),
    listProperties: vi.fn(),
    listPeople: vi.fn(),
    listOfficeMembers: vi.fn(),
    listPendingOfficeInvites: vi.fn(),
    saveProperty: vi.fn(),
    savePropertyFromParcel: vi.fn(),
    getOfficeServices: vi.fn(),
    saveOfficeServices: vi.fn(),
    lookupParcel: vi.fn(),
    checkOfficeServices: vi.fn(),
    propertyHomeStatus: vi.fn(),
    locateProperty: vi.fn(),
    peerConnect: vi.fn(),
    peerConnectFinish: vi.fn(),
    propertySite: vi.fn(),
    propertyWeather: vi.fn(),
    residenceStatus: vi.fn(),
    listMyHomes: vi.fn(),
    listCommissions: vi.fn(),
    listTeams: vi.fn(),
    listTeamMembers: vi.fn(),
    memberPurser: vi.fn(),
    listSops: vi.fn(),
    listBudgets: vi.fn(),
    listExpenses: vi.fn(),
    budgetSummary: vi.fn(),
  };
});

import {
  FolioError,
  checkOfficeServices,
  getOfficeServices,
  locateProperty,
  peerConnect,
  peerConnectFinish,
  propertyHomeStatus,
  propertySite,
  propertyWeather,
  residenceStatus,
  listMyHomes,
  listCommissions,
  listTeams,
  listTeamMembers,
  listAssets,
  listOfficeMembers,
  listOffices,
  listPendingOfficeInvites,
  listPeople,
  listProperties,
  listStaff,
  listTasks,
  listSops,
  listBudgets,
  listExpenses,
  budgetSummary,
  saveOfficeServices,
  lookupParcel,
  saveProperty,
  savePropertyFromParcel,
  type ServiceCheck,
} from "./lib/mcp.ts";

const emptyPage = () => ({ success: true, total: 0, limit: 20, offset: 0, rows: [] });

function signInForTest() {
  const secret = generateSecretKey();
  setSessionNsec(nip19.nsecEncode(secret));
  setStoredNpub(nip19.npubEncode(getPublicKey(secret)));
}

const office = (role = "principal") => ({
  success: true, total: 1, limit: 20, offset: 0,
  rows: [{ id: "of1", name: "VanZandt Family Estate", short: "VanZandt", principal: "Lonnie", place: "Addison County, VT", your_roles: [role] }],
});

const savedProperty = (extra: Record<string, unknown> = {}) => ({
  success: true,
  property: { id: "prp-1", office_id: "of1", name: "North pasture barn", address: "12 Town Hill Rd", acreage: 12.5, ...extra },
});

async function openStewardLens() {
  signInForTest();
  window.history.pushState({}, "", "/?lens=steward");
  render(<App />);
  expect(await screen.findByRole("heading", { level: 1, name: "Assets" })).toBeInTheDocument();
  const loadOffices = screen.queryByRole("button", { name: "Load offices" });
  if (loadOffices) await userEvent.click(loadOffices);
  const loadProperties = screen.queryByRole("button", { name: "Load properties" });
  if (loadProperties) await userEvent.click(loadProperties);
}

const openPropertyTab = () => openStewardLens();

async function openAddProperty() {
  await userEvent.click(await screen.findByRole("button", { name: "Add asset" }));
  await userEvent.type(await screen.findByRole("combobox", { name: "Tags" }), "prop{Enter}");
}

async function openIntegrations() {
  signInForTest();
  window.history.pushState({}, "", "/integrations");
  render(<App />);
  expect(await screen.findByRole("heading", { level: 1, name: "Integrations" })).toBeInTheDocument();
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("foliosteward:office", "of1");
  vi.mocked(listOffices).mockResolvedValue(office() as never);
  vi.mocked(listAssets).mockResolvedValue(emptyPage() as never);
  vi.mocked(listStaff).mockResolvedValue(emptyPage() as never);
  vi.mocked(listTasks).mockResolvedValue(emptyPage() as never);
  vi.mocked(listProperties).mockResolvedValue(emptyPage() as never);
  vi.mocked(listPeople).mockResolvedValue(emptyPage() as never);
  vi.mocked(listSops).mockResolvedValue(emptyPage() as never);
  vi.mocked(listBudgets).mockResolvedValue(emptyPage() as never);
  vi.mocked(listExpenses).mockResolvedValue(emptyPage() as never);
  vi.mocked(budgetSummary).mockResolvedValue({
    success: true, office_id: "of1", fiscal_year: 2026, rows: [],
    total: { category: "total", budgeted: 0, paid: 0, pending: 0, planned: 0, remaining: 0, variance_usd: 0, variance_pct: null },
  } as never);
  vi.mocked(listPendingOfficeInvites).mockResolvedValue(emptyPage() as never);
  vi.mocked(listOfficeMembers).mockResolvedValue({ success: true, members: [], total: 0, limit: 20, offset: 0 } as never);
  vi.mocked(saveProperty).mockReset();
  vi.mocked(savePropertyFromParcel).mockReset();
  vi.mocked(getOfficeServices).mockReset();
  vi.mocked(getOfficeServices).mockResolvedValue({
    success: true,
    services: { office_id: "of1", goodearth_service: "", homedata_agent: "", updated_at: "" },
  });
  vi.mocked(saveOfficeServices).mockReset();
  vi.mocked(checkOfficeServices).mockReset();
  vi.mocked(checkOfficeServices).mockResolvedValue({ success: true, office_id: "of1", goodearth: unlinked(), homedata: unlinked() });
  vi.mocked(propertyHomeStatus).mockReset();
  vi.mocked(propertyHomeStatus).mockResolvedValue({ success: true, property_id: "prp-1", linked: false });
  vi.mocked(locateProperty).mockReset();
  vi.mocked(peerConnect).mockReset();
  vi.mocked(peerConnectFinish).mockReset();
  vi.mocked(propertySite).mockResolvedValue({
    success: true, property_id: "prp-1", ref: "folio://office/of1/property/prp-1",
    parcel: null, terrain: null, soil: null, climate: null, errors: {},
  });
  vi.mocked(residenceStatus).mockResolvedValue({ success: true, linked: false });
  vi.mocked(propertyWeather).mockResolvedValue({ success: true, readings: [] });
  vi.mocked(listMyHomes).mockResolvedValue({ success: true, total: 0, limit: 20, offset: 0, rows: [], homes: [] });
  vi.mocked(listCommissions).mockResolvedValue({ success: true, total: 0, limit: 20, offset: 0, rows: [] });
  vi.mocked(listTeams).mockResolvedValue({ success: true, total: 0, limit: 20, offset: 0, rows: [] });
  vi.mocked(listTeamMembers).mockResolvedValue({ success: true, total: 0, limit: 20, offset: 0, rows: [], members: [] });
});

function unlinked(): ServiceCheck {
  return { linked: false, link: "", npub: "", ok: false, error: "" };
}

const HOME_NPUB = "npub14fpd4djdjxfuwaf7quv3nu4vsq9q8ap5aldmfdtr8wsrxla4kt2swvy2jv";

const located = { lat: 44.003333, lon: -73.123456, source: "GoodEarth", matched_address: "12 TOWN HILL RD" };

const liveHome = (extra: Record<string, unknown> = {}) => ({
  success: true,
  property_id: "prp-1",
  linked: true,
  agent: "home-data-agent@tollbooth-dpyc.org",
  agent_npub: HOME_NPUB,
  presence: {
    state: "live" as const,
    last_seen: "2026-12-29T14:05:00Z",
    snapshots: 40,
    typical_gap_seconds: 900,
    relays: ["wss://relay.example"],
    note: "",
  },
  summary: {
    home: "Farmhouse",
    taken_at: "2026-12-29T14:05:00Z",
    devices: 6,
    reachable: 5,
    unreachable: 1,
    low_battery: 1,
    sensors: [
      { kind: "temperature", label: "Temperature", count: 2, min: 18, max: 21.5, unit: "°C" },
      { kind: "contact", label: "Contact", count: 4, active: 1, active_label: "open" },
    ],
  },
  ...extra,
});

describe("manual property creation", () => {
  it("saves a property by hand with no public record", async () => {
    vi.mocked(saveProperty).mockResolvedValue(savedProperty() as never);
    await openPropertyTab();
    await openAddProperty();
    expect(screen.getByRole("dialog", { name: "Add asset" })).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Name"), "North pasture barn");
    await userEvent.type(screen.getByLabelText("Address"), "12 Town Hill Rd");
    await userEvent.type(screen.getByLabelText("Acres"), "12.5");
    await userEvent.type(screen.getByLabelText("Grand List year"), "2025");
    await userEvent.click(screen.getByRole("button", { name: "Save property" }));
    expect(saveProperty).toHaveBeenCalledWith({
      office_id: "of1", name: "North pasture barn", address: "12 Town Hill Rd", acreage: 12.5, assessed_year: 2025, tags: "Property",
    });
    expect(savePropertyFromParcel).not.toHaveBeenCalled();
    expect(await screen.findByRole("status")).toHaveTextContent("Saved North pasture barn.");
    expect(screen.queryByRole("dialog", { name: "Add asset" })).not.toBeInTheDocument();
  });

  it("asks for a name and refuses a bad acreage before calling the folio", async () => {
    await openPropertyTab();
    await openAddProperty();
    await userEvent.click(screen.getByRole("button", { name: "Save property" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Give the property a name.");
    await userEvent.type(screen.getByLabelText("Name"), "Cabin");
    await userEvent.type(screen.getByLabelText("Acres"), "lots");
    await userEvent.click(screen.getByRole("button", { name: "Save property" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Acres must be a number");
    expect(saveProperty).not.toHaveBeenCalled();
  });

  it("prefills from a public record and keeps its outline when saved", async () => {
    const candidate = {
      candidate_id: "c1", source_id: "vt-addison", source_name: "Addison County", source_url: "", record_id: "r1",
      parcel_id: "387-120-11531", address: "4029 Case Street", town: "MIDDLEBURY", county: "Addison County", state: "VT",
      acreage: 3.2, land_use: "Residential", assessed_land: null, assessed_improvements: null, assessed_total: 234200,
      assessed_year: 2025, deed_book: "318", deed_page: "44", owner: "VanZandt", retrieved_at: "",
      geometry: { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] }, provenance: [],
    } as ParcelCandidate;
    vi.mocked(lookupParcel).mockResolvedValue({ success: true, status: "ok", message: "", total: 1, limit: 20, offset: 0, rows: [candidate] } as never);
    vi.mocked(savePropertyFromParcel).mockResolvedValue(savedProperty({ id: "prp-9", geometry: candidate.geometry }) as never);
    vi.mocked(saveProperty).mockResolvedValue(savedProperty({ id: "prp-9", name: "Case Street house" }) as never);
    vi.mocked(listProperties).mockResolvedValue(emptyPage() as never);
    await openPropertyTab();
    await openAddProperty();
    await userEvent.type(screen.getByLabelText("Description"), "4029 Case Street");
    await userEvent.click(screen.getByRole("button", { name: "Look up" }));
    await userEvent.click(await screen.findByRole("button", { name: "Pick" }));
    await userEvent.click(await screen.findByRole("button", { name: "Use these details" }));
    expect(screen.getByLabelText("Name")).toHaveValue("4029 Case Street");
    expect(screen.getByLabelText("Parcel id")).toHaveValue("387-120-11531");
    expect(screen.getByLabelText("Listed value")).toHaveValue("234200");
    await userEvent.clear(screen.getByLabelText("Name"));
    await userEvent.type(screen.getByLabelText("Name"), "Case Street house");
    await userEvent.click(screen.getByRole("button", { name: "Save property" }));
    expect(savePropertyFromParcel).toHaveBeenCalledWith({ office_id: "of1", source_id: "vt-addison", record_id: "r1", name: "Case Street house" });
    expect(saveProperty).toHaveBeenCalledWith(expect.objectContaining({ property_id: "prp-9", name: "Case Street house", parcel_id: "387-120-11531" }));
    expect(await screen.findByRole("cell", { name: "Case Street house" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "View" }));
    expect(await screen.findByLabelText("Case Street house parcel outline")).toBeInTheDocument();
  });
});

describe("connected services", () => {
  it("accepts a NIP-05 alias or an npub and refuses anything else", () => {
    expect(serviceIdentityProblem("home-data-agent@tollbooth-dpyc.org")).toBe("");
    expect(serviceIdentityProblem("")).toBe("");
    expect(serviceIdentityProblem("not an alias")).toMatch(/NIP-05/);
  });

  it("loads the office links and saves a new HomeData alias", async () => {
    vi.mocked(getOfficeServices).mockResolvedValue({
      success: true,
      services: { office_id: "of1", goodearth_service: "goodearth@tollbooth-dpyc.org", homedata_agent: "", updated_at: "" },
    });
    vi.mocked(saveOfficeServices).mockResolvedValue({
      success: true,
      services: { office_id: "of1", goodearth_service: "goodearth@tollbooth-dpyc.org", homedata_agent: "home-data-agent@tollbooth-dpyc.org", updated_at: "" },
    });
    await openIntegrations();
    expect(await screen.findByText("goodearth@tollbooth-dpyc.org")).toBeInTheDocument();
    expect(getOfficeServices).toHaveBeenCalledWith("of1");
    await userEvent.click(screen.getByRole("button", { name: "Add an office agent, HomeData" }));
    await userEvent.type(screen.getByRole("textbox", { name: /NIP-05 alias or npub/ }), "home-data-agent@tollbooth-dpyc.org");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(saveOfficeServices).toHaveBeenCalledWith("of1", { homedata_agent: "home-data-agent@tollbooth-dpyc.org" });
    expect(await screen.findByText("home-data-agent@tollbooth-dpyc.org")).toBeInTheDocument();
    expect(checkOfficeServices).not.toHaveBeenCalled();
    expect(await screen.findByRole("status")).toHaveTextContent("Saved.");
  });

  it("asks for nothing when the usual services are in use, and goes back to them", async () => {
    const own = { office_id: "of1", goodearth_service: "goodearth@example.org", homedata_agent: "", updated_at: "" };
    vi.mocked(getOfficeServices).mockResolvedValue({ success: true, services: own });
    vi.mocked(saveOfficeServices).mockResolvedValue({ success: true, services: { ...own, goodearth_service: "" } });
    await openIntegrations();
    expect(await screen.findByText("The home linked on each property")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Change, GoodEarth" }));
    await userEvent.click(screen.getByRole("button", { name: "Use the public GoodEarth" }));
    expect(saveOfficeServices).toHaveBeenCalledWith("of1", { goodearth_service: "" });
    expect(await screen.findByText("The public GoodEarth")).toBeInTheDocument();
  });

  it("leaves People to people", async () => {
    signInForTest();
    window.history.pushState({}, "", "/people?lens=steward");
    render(<App />);
    expect(await screen.findByRole("heading", { level: 1, name: "People" })).toBeInTheDocument();
    expect(document.querySelector("main")).not.toHaveTextContent(/GoodEarth|HomeData|NIP-05 or npub/);
    expect(getOfficeServices).not.toHaveBeenCalled();
  });

  it("does not save an identity that is neither alias nor npub", async () => {
    vi.mocked(getOfficeServices).mockResolvedValue({
      success: true,
      services: { office_id: "of1", goodearth_service: "", homedata_agent: "", updated_at: "" },
    });
    await openIntegrations();
    await userEvent.click(await screen.findByRole("button", { name: "Use a different one, GoodEarth" }));
    await userEvent.type(screen.getByRole("textbox", { name: /NIP-05 alias or npub/ }), "good earth");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Use a NIP-05 alias");
    expect(saveOfficeServices).not.toHaveBeenCalled();
  });
});

describe("connected service lights", () => {
  it("lights each service from its check and connects GoodEarth by Nostr approval", async () => {
    vi.mocked(getOfficeServices).mockResolvedValue({
      success: true,
      services: { office_id: "of1", goodearth_service: "", homedata_agent: "home-data-agent@tollbooth-dpyc.org", homedata_property_id: "prp-1", updated_at: "" },
    });
    vi.mocked(listProperties).mockResolvedValue({ ...emptyPage(), total: 1, rows: [savedProperty().property] } as never);
    vi.mocked(checkOfficeServices).mockResolvedValue({
      success: true,
      office_id: "of1",
      goodearth: { linked: false, link: "", npub: "", ok: true, endpoint: "https://goodearth-mcp.fastmcp.app/mcp", connected: false },
      homedata: { linked: true, link: "home-data-agent@tollbooth-dpyc.org", npub: HOME_NPUB, ok: true, connected: true, presence: liveHome().presence },
    });
    vi.mocked(peerConnect).mockResolvedValue({ success: true, phrase: "folio-phrase", relay: "wss://relay.example" });
    vi.mocked(peerConnectFinish).mockResolvedValue({ success: true });
    await openIntegrations();
    await userEvent.click(await screen.findByRole("button", { name: "Check connections" }));
    expect(await screen.findByText("Public GoodEarth · Answering · connect your npub")).toBeInTheDocument();
    expect(screen.getByText("Live · connected")).toBeInTheDocument();
    expect(screen.getByText(/goodearth-mcp\.fastmcp\.app/)).toBeInTheDocument();
    expect(screen.getByText(/Last seen Dec 29, 2026/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Connect GoodEarth" }));
    expect(peerConnect).toHaveBeenCalledWith("goodearth", "of1");
    expect(await screen.findByText(/Approve it in your Nostr client/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(peerConnectFinish).toHaveBeenCalledWith("goodearth", "folio-phrase", "of1");
    expect(checkOfficeServices).toHaveBeenCalledTimes(2);
  });

  it("shows why a link does not answer", async () => {
    vi.mocked(checkOfficeServices).mockResolvedValue({
      success: true,
      office_id: "of1",
      goodearth: { linked: true, link: "nobody@example.org", npub: "", ok: false, error: "goodearth_service: no NIP-05 name 'nobody'" },
      homedata: unlinked(),
    });
    await openIntegrations();
    await userEvent.click(await screen.findByRole("button", { name: "Check connections" }));
    expect(await screen.findByText("goodearth_service: no NIP-05 name 'nobody'")).toBeInTheDocument();
    expect(screen.getByText("Not linked")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Connect HomeData" })).toBeInTheDocument();
  });
});

describe("property geolocation and HomeData", () => {
  it("shows a GoodEarth location on the card and the lit HomeData home", async () => {
    vi.mocked(listProperties).mockResolvedValue({ ...emptyPage(), total: 1, rows: [savedProperty({ location: located }).property] } as never);
    vi.mocked(propertyHomeStatus).mockResolvedValue(liveHome());
    vi.mocked(residenceStatus).mockResolvedValue({
      success: true, linked: true, home: "Farmhouse", role: "owner", publishing: "live", publishing_label: "Live",
      last_snapshot_at: "2026-12-29T14:05:00Z",
      summary: { devices: 6, reachable: 5, unreachable: 1, battery_low: 1 },
    });
    await openPropertyTab();
    expect(await screen.findByRole("cell", { name: "North pasture barn" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "View" }));
    expect(await screen.findByRole("img", { name: "North pasture barn on the map" })).toBeInTheDocument();
    expect(await screen.findByText(/HomeData live/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Records" }));
    const records = screen.getByRole("dialog", { name: "Records" });
    expect(within(records).getByText("Located via GoodEarth")).toBeInTheDocument();
    expect(within(records).getByText("44.00333, -73.12346")).toBeInTheDocument();
    await userEvent.click(within(records).getByRole("button", { name: "Close" }));
    await userEvent.click(document.querySelector('[data-tile="home"]') as HTMLElement);
    expect((await screen.findAllByText(/^Heard /)).length).toBeGreaterThan(0);
    expect(screen.getByText("Online")).toBeInTheDocument();
    expect(residenceStatus).toHaveBeenCalledWith({ property_id: "prp-1" });
  });

  it("flags only the property its list row says is off the map", async () => {
    const listRow = (id: string, name: string, located?: boolean) => ({ id, office_id: "of1", name, town: "PANTON", tags: ["Property"], located });
    vi.mocked(listProperties).mockResolvedValue({
      ...emptyPage(), total: 3, rows: [listRow("prp-1", "Cottage", true), listRow("prp-2", "Woodlot", false), listRow("prp-3", "Orchard")],
    } as never);
    await openPropertyTab();
    const row = async (name: string) => (await screen.findByRole("button", { name })).closest("tr") as HTMLElement;
    expect(within(await row("Woodlot")).getByText("Not on the map")).toBeInTheDocument();
    expect(within(await row("Cottage")).queryByText("Not on the map")).not.toBeInTheDocument();
    expect(within(await row("Orchard")).queryByText("Not on the map")).not.toBeInTheDocument();
    expect(within(await row("Cottage")).getByRole("cell", { name: "Panton" })).toBeInTheDocument();
    const strip = screen.getByRole("list", { name: "Attention" });
    expect(within(strip).getAllByRole("listitem").map((item) => item.textContent)).toEqual(["WoodlotNot on the map"]);
  });

  it("tells a patron who is not a HomeData owner how to read the sensors", async () => {
    vi.mocked(listProperties).mockResolvedValue({ ...emptyPage(), total: 1, rows: [savedProperty().property] } as never);
    vi.mocked(propertyHomeStatus).mockResolvedValue(
      liveHome({ summary: null, summary_error: "homedata_refused", summary_message: "this npub is not an owner of that home" }),
    );
    vi.mocked(residenceStatus).mockResolvedValue({
      success: true, linked: true, home: "Farmhouse", access: "none",
      message: "Add your npub to the home's owners in the HomeData app to read the sensors.",
    });
    await openPropertyTab();
    expect(await screen.findByRole("cell", { name: "North pasture barn" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "View" }));
    await screen.findByRole("heading", { name: "North pasture barn" });
    await userEvent.click(document.querySelector('[data-tile="home"]') as HTMLElement);
    expect(await screen.findByText(/Add your npub to the home's owners in the HomeData app/)).toBeInTheDocument();
  });

  it("locates a property with GoodEarth, connecting first when asked", async () => {
    vi.mocked(listProperties).mockResolvedValue({ ...emptyPage(), total: 1, rows: [savedProperty().property] } as never);
    vi.mocked(locateProperty)
      .mockRejectedValueOnce(new FolioError("goodearth_connect", "Connect GoodEarth."))
      .mockResolvedValueOnce({ success: true, status: "located", property: { ...savedProperty().property, location: located } } as never);
    vi.mocked(peerConnect).mockResolvedValue({ success: true, phrase: "folio-phrase", relay: "wss://relay.example" });
    vi.mocked(peerConnectFinish).mockResolvedValue({ success: true });
    await openPropertyTab();
    expect(await screen.findByRole("cell", { name: "North pasture barn" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "View" }));
    expect(await screen.findByText("Not on the map yet.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Locate" }));
    await userEvent.click(await screen.findByRole("button", { name: "Connect GoodEarth" }));
    await userEvent.click(await screen.findByRole("button", { name: "Done" }));
    expect(peerConnectFinish).toHaveBeenCalledWith("goodearth", "folio-phrase", "of1");
    expect(await screen.findByText("Located via GoodEarth")).toBeInTheDocument();
    expect(locateProperty).toHaveBeenCalledTimes(2);
  });

  it("hides Locate from a member who cannot change properties", async () => {
    vi.mocked(listOffices).mockResolvedValue(office("advisor") as never);
    vi.mocked(listProperties).mockResolvedValue({ ...emptyPage(), total: 1, rows: [savedProperty().property] } as never);
    await openPropertyTab();
    expect(await screen.findByRole("cell", { name: "North pasture barn" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "View" }));
    expect(await screen.findByText("Not on the map yet.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Locate" })).toBeNull();
  });

  it("says when a saved property was located", async () => {
    vi.mocked(saveProperty).mockResolvedValue({ ...savedProperty({ location: located }), locate: { success: true, status: "located" } } as never);
    await openPropertyTab();
    await openAddProperty();
    await userEvent.type(await screen.findByLabelText("Name"), "North pasture barn");
    await userEvent.click(screen.getByRole("button", { name: "Save property" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Saved North pasture barn.");
  });
});

describe("steward labels", () => {
  it("calls the workbench Tasks, separates the Steward's Crew from Family Members, in one list", async () => {
    signInForTest();
    window.history.pushState({}, "", "/?lens=steward");
    render(<App />);
    expect(await screen.findByRole("heading", { level: 1, name: "Assets" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Steward" })).toHaveAttribute("aria-pressed", "true");
    expect(document.body.textContent).not.toMatch(/seneschal|sensechal/i);
    expect(screen.queryByRole("dialog", { name: "Add asset" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("link", { name: /Tasks/ }));
    expect(await screen.findByRole("heading", { level: 1, name: "Tasks" })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/dispatch|work order|assignment/i);
    await userEvent.click(screen.getByRole("link", { name: /Assets/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Add asset" }));
    expect(await screen.findByRole("dialog", { name: "Add asset" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Public records" })).not.toBeInTheDocument();
    await userEvent.type(screen.getByRole("combobox", { name: "Tags" }), "prop{Enter}");
    expect(screen.getByRole("heading", { name: "Public records" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Office services/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Connected services/ })).not.toBeInTheDocument();
  });

  it("lays out Profile with the SDK AccountPage masonry and the app's own preferences", async () => {
    signInForTest();
    window.history.pushState({}, "", "/profile");
    render(<App />);
    await screen.findByText("Session key");
    const bodies = document.querySelectorAll("[data-masonry]");
    expect(bodies.length).toBeGreaterThan(0);
    for (const body of bodies) expect(body.className).toBe("");
    for (const name of ["Theme", "Text size"]) expect(screen.getByRole("radiogroup", { name })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Time zone" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Sponsorship" })).toBeInTheDocument();
    expect(within(document.body).getByRole("button", { name: "Sign out" })).toBeInTheDocument();
  });

  it("sets About as a colophon: named links and no bare dash", async () => {
    signInForTest();
    window.history.pushState({}, "", "/profile");
    render(<App />);
    const about = (await screen.findByText("About")).closest("details")!;
    expect(about).toHaveTextContent("Not reported");
    expect(within(about).getByRole("link", { name: "foliosteward-mcp" })).toHaveAttribute("href", "https://github.com/lonniev/foliosteward-mcp");
    expect(within(about).getByRole("link", { name: "Apache 2.0" })).toBeInTheDocument();
    expect(within(about).getByRole("link", { name: /64\/045,999/ })).toBeInTheDocument();
    expect(document.querySelectorAll('[data-account-group="about"]')).toHaveLength(1);
  });

  it("names a tool in words on the Profile statement", () => {
    expect(toolName("foliosteward_list_family_offices")).toBe("List family offices");
  });
});
