import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { generateSecretKey, getPublicKey, nip19 } from "nostr-tools";
import { getStoredNpub, setSessionNsec, setStoredNpub } from "@tollbooth-dpyc/web";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App.tsx";
import { FolioError } from "./lib/mcp.ts";
import { longDay, todayIso } from "./lib/assetCalendar.ts";
vi.mock("./lib/townName.ts", () => ({ townAt: vi.fn().mockResolvedValue("Panton, Vermont") }));
import { PEOPLE_PORTRAITS } from "./lib/peoplePortraits.ts";

vi.mock("./lib/mcp.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./lib/mcp.ts")>();
  return {
    ...actual,
    listOffices: vi.fn(),
    listPeople: vi.fn(),
    listDocuments: vi.fn(),
    listOfficeMembers: vi.fn(),
    listPendingOfficeInvites: vi.fn(),
    savePerson: vi.fn(),
    getByRef: vi.fn(),
    saveDocument: vi.fn(),
    shareMyLocation: vi.fn(),
    listBookings: vi.fn(),
    listTasks: vi.fn(),
    listSops: vi.fn(),
    listAssets: vi.fn(),
    listProperties: vi.fn(),
    officeCalendar: vi.fn(),
  };
});

import { calendarOfLists } from "./test/calendarOfLists.ts";
import { officeCalendar, getByRef, listAssets, listBookings, listDocuments, listProperties, listSops, listTasks, shareMyLocation, listOfficeMembers, listOffices, listPendingOfficeInvites, listPeople, savePerson } from "./lib/mcp.ts";

const SAMPLE = /Bibury Stone Manor|SY Halcyon|Ada Counsel|Bea Crew|Sample folio|\$[0-9]/i;

function signInForTest() {
  const secret = generateSecretKey();
  setSessionNsec(nip19.nsecEncode(secret));
  setStoredNpub(nip19.npubEncode(getPublicKey(secret)));
}

const peopleRows = [
  { id: "rol-1", office_id: "off-ash", name: "Ada Counsel", role: "Counsel", npub: "npub1ada", notes: "", email: "", phone: "", category: "lawyer", teams: ["advisors"], rolodex_id: "rol-1", staff_id: "" },
  { id: "rol-2", office_id: "off-ash", name: "Bea Crew", role: "Keeper", npub: "npub1bea", notes: "", email: "", phone: "", category: "vendor", teams: ["crew"], rolodex_id: "rol-2", staff_id: "stf-1" },
];

vi.mock("./components/LocationMap.tsx", () => ({ LocationMap: ({ label }: { label: string }) => <div>{label}</div> }));

const some = (rows: unknown[] = []) => ({ success: true, total: rows.length, limit: 100, offset: 0, rows }) as never;

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  for (const read of [listBookings, listTasks, listSops, listAssets, listProperties]) vi.mocked(read).mockResolvedValue(some());
  vi.mocked(officeCalendar).mockImplementation(calendarOfLists({ listBookings, listTasks, listSops, listAssets, listProperties }));
  vi.mocked(getByRef).mockResolvedValue({ success: true, row: { notes: "Calls before noon", nip05: "", custom_fields: [{ key: "birthday", value: "May" }] } } as never);
  window.history.pushState({}, "", "/people");
  vi.mocked(listOffices).mockResolvedValue({
    success: true,
    total: 1,
    limit: 20,
    offset: 0,
    rows: [{ id: "off-ash", name: "Ashcombe", short: "Ashcombe", principal: "Owner", place: "Cotswolds", your_roles: ["principal"] }],
  });
  vi.mocked(listOfficeMembers).mockResolvedValue({
    success: true,
    members: [{ member_npub: "npub1principal", role: "principal", status: "active" }],
    total: 1,
    limit: 20,
    offset: 0,
  });
  vi.mocked(listPendingOfficeInvites).mockResolvedValue({ success: true, total: 0, limit: 20, offset: 0, rows: [] });
  vi.mocked(listDocuments).mockResolvedValue({ success: true, total: 0, limit: 20, offset: 0, rows: [], vault_ready: true, folders: [] });
  vi.mocked(listPeople).mockResolvedValue({
    success: true,
    total: 2,
    limit: 100,
    offset: 0,
    rows: peopleRows,
  });
  vi.mocked(savePerson).mockResolvedValue({ success: true });
});

describe("People", () => {
  it("uses one compact heading and filters the list by the selected chip", async () => {
    signInForTest();
    localStorage.setItem("foliosteward:office", "off-ash");
    const user = userEvent.setup();
    render(<App />);
    expect(await screen.findByRole("heading", { name: "People" })).toBeInTheDocument();
    expect(screen.queryByText("Live people unavailable.")).not.toBeInTheDocument();
    expect(screen.queryByText("PEOPLE")).not.toBeInTheDocument();
    expect(await screen.findByText("Ada Counsel")).toBeInTheDocument();
    expect(screen.getByText("Bea Crew")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Family Members" })).not.toBeInTheDocument();
    vi.mocked(listPeople).mockResolvedValue({
      success: true,
      total: 1,
      limit: 100,
      offset: 0,
      rows: [
        { id: "rol-2", office_id: "off-ash", name: "Bea Crew", role: "Keeper", npub: "npub1bea", notes: "", email: "", phone: "", category: "vendor", teams: ["crew"], rolodex_id: "rol-2", staff_id: "stf-1" },
      ],
    });
    await user.click(within(screen.getByRole("group", { name: "Team" })).getByRole("button", { name: "Crew" }));
    expect(await screen.findByText("Bea Crew")).toBeInTheDocument();
    expect(screen.queryByText("Ada Counsel")).not.toBeInTheDocument();
    expect(listPeople).toHaveBeenCalledWith("off-ash", "crew", { limit: 100, offset: 0 });
  });

  it("shows a specific load error and no large art", async () => {
    signInForTest();
    localStorage.setItem("foliosteward:office", "off-ash");
    vi.mocked(listPeople).mockRejectedValue(
      new FolioError("tool_not_priced", "Tool 'foliosteward_list_people' is not yet in the pricing model."),
    );
    render(<App />);
    const alert = (await screen.findByText(/People could not be loaded\./)).closest('[role="alert"]');
    expect(alert).toHaveTextContent("no price yet");
    expect(screen.queryByText("Can't reach the folio right now.")).not.toBeInTheDocument();
    expect(document.querySelector(".folio-notice img.estate-scene")).toBeNull();
  });

  it("lists a placeholder person with no npub and asks for a key before a team seat", async () => {
    signInForTest();
    localStorage.setItem("foliosteward:office", "off-ash");
    vi.mocked(listPeople).mockResolvedValue({
      success: true,
      total: 1,
      limit: 100,
      offset: 0,
      rows: [
        { id: "rol-3", office_id: "off-ash", name: "Family Cousin", role: "cousin", npub: "", notes: "", email: "", phone: "", category: "family", teams: [], rolodex_id: "rol-3", staff_id: "" },
      ],
    });
    const user = userEvent.setup();
    render(<App />);
    expect(await screen.findByText("Family Cousin")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Family Cousin" }));
    await user.click(await screen.findByRole("button", { name: "Open the full record" }));
    const details = await screen.findByRole("region", { name: "Person details" });
    expect(within(details).getByText("No sign-in")).toBeInTheDocument();
    await user.click(within(details).getByRole("button", { name: "Family" }));
    expect(await screen.findByRole("status")).toHaveTextContent("A Nostr key (npub) is required before assigning a signed team seat.");
  });
});

describe("People layouts by lens", () => {
  it("shows a Principal portrait-card gallery and opens live details from a card", async () => {
    signInForTest();
    localStorage.setItem("foliosteward:office", "off-ash");
    const user = userEvent.setup();
    render(<App />);
    expect(await screen.findByRole("region", { name: "People" })).toBeInTheDocument();
    expect(document.querySelectorAll(".people-board .trophy-card")).toHaveLength(2);
    expect(document.querySelectorAll(".people-board .person-glyph")).toHaveLength(2);
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Search people")).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/NpubGate/);
    await user.click(screen.getByRole("button", { name: "Ada Counsel" }));
    await user.click(await screen.findByRole("button", { name: "Open the full record" }));
    const details = await screen.findByRole("region", { name: "Person details" });
    expect(within(details).getByRole("heading", { name: "Ada Counsel" })).toBeInTheDocument();
    expect(within(details).getByText("Counsel · lawyer")).toBeInTheDocument();
    expect(within(details).getByText("npub1ada")).toBeInTheDocument();
  });

  it("keeps the Steward directory as a searchable table with modal add and edit", async () => {
    signInForTest();
    localStorage.setItem("foliosteward:office", "off-ash");
    window.history.pushState({}, "", "/people?lens=steward");
    const user = userEvent.setup();
    render(<App />);
    expect(await screen.findByRole("region", { name: "People directory" })).toBeInTheDocument();
    expect(screen.getByRole("searchbox", { name: "Search people" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Ada Counsel" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Bea Crew" })).toBeInTheDocument();
    expect(document.querySelector(".people-board")).toBeNull();
    expect(screen.getByText("Page 1 of 1 · 2 total")).toBeInTheDocument();

    await user.type(screen.getByRole("searchbox", { name: "Search people" }), "Ada");
    await user.keyboard("{Enter}");
    expect(screen.getByRole("cell", { name: "Ada Counsel" })).toBeInTheDocument();
    expect(screen.queryByRole("cell", { name: "Bea Crew" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear" }));

    await user.click(screen.getByRole("button", { name: "Add" }));
    expect(screen.getByRole("dialog", { name: "Add person" })).toBeInTheDocument();
    await user.type(screen.getByLabelText("Name"), "Cora Craft");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(savePerson).toHaveBeenCalled();

    const adaRow = screen.getByRole("cell", { name: "Ada Counsel" }).closest("tr") as HTMLElement;
    await user.click(within(adaRow).getByRole("button", { name: "Edit" }));
    expect(await screen.findByRole("dialog", { name: "Edit person" })).toBeInTheDocument();
  });

  it("shows an empty team as one portrait and a single Add control", async () => {
    signInForTest();
    localStorage.setItem("foliosteward:office", "off-ash");
    vi.mocked(listPeople).mockResolvedValue(some());
    window.history.pushState({}, "", "/people?lens=steward&team=advisors");
    render(<App />);
    expect(await screen.findByText("No advisors on this folio yet.")).toBeInTheDocument();
    expect(document.querySelector(".empty-state img")).toHaveAttribute("src", "/images/person-counsel.jpg");
    expect(screen.getAllByRole("button", { name: /^Add/ })).toHaveLength(1);

    await userEvent.setup().click(screen.getByRole("button", { name: "Add" }));
    expect(await screen.findByRole("dialog", { name: "Add person" })).toBeInTheDocument();
  });

  it("ghosts the Principal People page as a six-portrait trophy gallery with no live names", async () => {
    signInForTest();
    localStorage.setItem("foliosteward:office", "off-ash");
    vi.mocked(listPeople).mockRejectedValue(
      new FolioError("insufficient_balance", "Insufficient balance: 0 sats available, 5 required."),
    );
    render(<App />);
    expect(await screen.findByText(/does not have enough credits/)).toBeInTheDocument();
    const ghost = document.querySelector(".folio-ghost.people-ghost");
    expect(ghost).not.toBeNull();
    expect(ghost).toHaveAttribute("aria-hidden", "true");
    expect(ghost?.querySelectorAll(".trophy-card.ghost-card.people-card")).toHaveLength(6);
    const portraits = [...(ghost?.querySelectorAll("img.ghost-portrait.people-portrait") ?? [])];
    expect(portraits.map((img) => img.getAttribute("src"))).toEqual([...PEOPLE_PORTRAITS]);
    for (const portrait of portraits) {
      expect(portrait).toHaveAttribute("alt", "");
      expect(portrait).toHaveAttribute("aria-hidden", "true");
    }
    expect(ghost?.querySelectorAll(".ghost-bar").length).toBeGreaterThan(0);
    expect(document.querySelector(".empty-state")).toBeNull();
    expect(screen.queryByText("No people on this folio yet.")).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(SAMPLE);
    expect(document.body.textContent).not.toMatch(/NpubGate/);
  });

  it("ghosts the Steward People page as a muted table skeleton", async () => {
    signInForTest();
    localStorage.setItem("foliosteward:office", "off-ash");
    window.history.pushState({}, "", "/people?lens=steward");
    vi.mocked(listPeople).mockRejectedValue(
      new FolioError("insufficient_balance", "Insufficient balance: 0 sats available, 5 required."),
    );
    render(<App />);
    expect(await screen.findByText(/does not have enough credits/)).toBeInTheDocument();
    const ghost = document.querySelector(".folio-ghost.people-ghost");
    expect(ghost).not.toBeNull();
    expect(ghost).toHaveAttribute("aria-hidden", "true");
    expect(ghost?.querySelector("table")).not.toBeNull();
    expect(ghost?.querySelectorAll("img")).toHaveLength(0);
    expect(document.querySelector(".people-board")).toBeNull();
    expect(document.querySelector(".empty-state")).toBeNull();
    expect(document.body.textContent).not.toMatch(SAMPLE);
  });
});

describe("person spread", () => {
  const today = todayIso();
  const open = async (name: string) => {
    localStorage.setItem("foliosteward:office", "off-ash");
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name }));
    await screen.findByRole("heading", { name });
    return user;
  };
  const person = (id: string, name: string, more = {}) => ({
    id, office_id: "off-ash", name, role: "", npub: "", notes: "", email: "", phone: "", category: "family", teams: [], rolodex_id: id, staff_id: "", ...more,
  });

  it("turns from person to person, reading the office calendar once and showing each only their own events", async () => {
    signInForTest();
    const ref = "folio://office/off-ash";
    const stay = { office_id: "off-ash", subject_ref: `${ref}/property/p1`, starts_on: today, ends_on: today, status: "confirmed" };
    vi.mocked(listProperties).mockResolvedValue(some([{ id: "p1", office_id: "off-ash", name: "Lake Lodge" }]));
    vi.mocked(listBookings).mockResolvedValue(some([
      { ...stay, id: "b1", holder_name: "Ada Counsel", holder_person_id: "rol-1" },
      // Another Ada: the id settles it, whatever the name says.
      { ...stay, id: "b2", subject_ref: `${ref}/property/p2`, holder_name: "Ada Counsel", holder_person_id: "rol-9" },
    ]));
    vi.mocked(listTasks).mockResolvedValue(some([
      { id: "t1", office_id: "off-ash", title: "Air the linen", assignee_ref: `${ref}/staff/stf-1`, due: today, status: "assigned" },
      { id: "t2", office_id: "off-ash", title: "Done already", assignee_ref: `${ref}/staff/stf-1`, due: today, status: "done" },
    ]));
    const user = await open("Ada Counsel");
    const day = () => screen.getByRole("button", { name: new RegExp(`^${longDay(today)}, today`) });
    expect(await screen.findByRole("button", { name: /^Lake Lodge.*Today/ })).toBeInTheDocument();
    expect(day()).toHaveAccessibleName(`${longDay(today)}, today, Lake Lodge, reserved`);
    expect(screen.queryByText("Air the linen")).not.toBeInTheDocument();
    expect(document.querySelector(".spread")?.textContent).not.toMatch(/\$|value/i);

    await user.click(screen.getByRole("button", { name: "Next person, Bea Crew" }));
    expect(await screen.findByRole("heading", { name: "Bea Crew" })).toBeInTheDocument();
    expect(day()).toHaveAccessibleName(`${longDay(today)}, today, Air the linen, task`);
    expect(screen.queryByText("Lake Lodge")).not.toBeInTheDocument();
    expect(officeCalendar).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: /All people/ }));
    expect(await screen.findByRole("region", { name: "People" })).toBeInTheDocument();
  });

  it("shows a photo, else the npub's avatar, else a ghosted headshot", async () => {
    signInForTest();
    vi.mocked(listPeople).mockResolvedValue(some([
      person("r1", "Photo", { npub: "npub1a", display_photo_document_id: "doc-face" }), person("r2", "Keyed", { npub: "npub1b" }), person("r3", "Plain"),
    ]));
    vi.mocked(getByRef).mockResolvedValue({ success: true, row: { id: "doc-face", file_url: "https://example.com/face.jpg" } } as never);
    const user = await open("Photo");
    expect(await screen.findByRole("img", { name: "Photo" })).toHaveAttribute("src", "https://example.com/face.jpg");
    await user.click(screen.getByRole("button", { name: /^Next person/ }));
    expect(document.querySelector(".spread .person-glyph")?.textContent).not.toBe("");
    await user.click(screen.getByRole("button", { name: /^Next person/ }));
    expect(within(screen.getByRole("img", { name: "Plain, no photo yet" })).getByTestId("ghosted-headshot")).toBeInTheDocument();
  });

  it("shows the last known location, and lets only the person themself share or stop", async () => {
    signInForTest();
    const me = getStoredNpub()!;
    const location = { lat: 44.13, lon: -73.31, located_at: new Date(Date.now() - 2 * 3_600_000).toISOString(), place: "At Lake Lodge" };
    vi.mocked(listPeople).mockResolvedValue(some([person("r1", "Ada", { npub: "npub1a", location }), person("r2", "Me", { npub: me }), person("r3", "Zed")]));
    vi.mocked(shareMyLocation).mockResolvedValue({ success: true });
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: { getCurrentPosition: (done: (at: unknown) => void) => done({ coords: { latitude: 1, longitude: 2, accuracy: 9 } }) },
    });
    const user = await open("Ada");
    await user.click(screen.getByRole("button", { name: /^At Lake Lodge\s*2 hours ago$/ }));
    expect(screen.getByRole("dialog", { name: "At Lake Lodge" })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/44\.13|73\.31/);
    expect(screen.getByRole("dialog")).toHaveTextContent("Ada on the map, 2 hours ago");
    expect(screen.queryByRole("button", { name: /my location|Stop sharing/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Next person/ }));
    await user.click(screen.getByRole("button", { name: "Share my location" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Share my location" }));
    expect(shareMyLocation).toHaveBeenCalledWith("off-ash", { lat: 1, lon: 2, accuracy_m: 9, town: "Panton, Vermont" });
    await user.click(screen.getByRole("button", { name: /^Next person/ }));
    expect(screen.queryByText(/location/i)).not.toBeInTheDocument();
  });

  it("keeps what the form does not show when a person is edited", async () => {
    signInForTest();
    const user = await open("Ada Counsel");
    await user.click(screen.getByRole("button", { name: "Open the full record" }));
    await user.click(screen.getByRole("button", { name: "Edit" }));
    expect(await screen.findByLabelText("Notes")).toHaveValue("Calls before noon");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(savePerson).toHaveBeenCalledWith(expect.objectContaining({
      entry_id: "rol-1", notes: "Calls before noon", custom_fields: JSON.stringify([{ key: "birthday", value: "May" }]),
    }));
  });

  it("names the principal on their page and in Family Members, with alias and npub", async () => {
    signInForTest();
    const npub = nip19.npubEncode(getPublicKey(generateSecretKey()));
    vi.mocked(listPeople).mockResolvedValue(some([person("r1", "Eleanor Ash", { npub, nip05: "ellie@ash.example", role: "principal", teams: ["family"] })]));
    vi.mocked(listOfficeMembers).mockResolvedValue({ success: true, members: [{ member_npub: npub, role: "principal", status: "active" }], total: 1, limit: 20, offset: 0 });
    window.history.pushState({}, "", "/people?team=family");
    await open("Eleanor Ash");
    const about = within(screen.getByRole("region", { name: "About this person" }));
    for (const text of ["Principal", "ellie@ash.example", npub]) expect(about.getByText(text)).toBeInTheDocument();
    const panel = within(screen.getByRole("heading", { name: /Family Members/ }).closest("section")!);
    for (const text of ["Eleanor Ash", "ellie@ash.example", npub]) expect(await panel.findByText(text)).toBeInTheDocument();
  });
});
