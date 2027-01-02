import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { generateSecretKey, getPublicKey, nip19 } from "nostr-tools";
import { setSessionNsec, setStoredNpub } from "@tollbooth-dpyc/web";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App.tsx";
import { FolioError } from "./lib/mcp.ts";
import { todayIso } from "./lib/assetCalendar.ts";
import { monthLabel, parseIsoDate } from "./lib/schedule.ts";

vi.mock("./lib/mcp.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./lib/mcp.ts")>();
  return {
    ...actual,
    listOffices: vi.fn(),
    listAssets: vi.fn(),
    listProperties: vi.fn(),
    listBookings: vi.fn(),
    listPeople: vi.fn(),
    requestBooking: vi.fn(),
    confirmBooking: vi.fn(),
    cancelBooking: vi.fn(),
    listOfficeMembers: vi.fn(),
    listPendingOfficeInvites: vi.fn(),
    listTasks: vi.fn(),
    listSops: vi.fn(),
    listDocuments: vi.fn(),
    listZones: vi.fn(),
    getByRef: vi.fn(),
    saveTask: vi.fn(),
  };
});

import {
  cancelBooking,
  confirmBooking,
  listAssets,
  listBookings,
  listOffices,
  listPeople,
  listPendingOfficeInvites,
  listOfficeMembers,
  listProperties,
  listDocuments,
  listSops,
  listTasks,
  listZones,
  requestBooking,
  getByRef,
  saveTask,
} from "./lib/mcp.ts";

const today = todayIso();
const empty = { success: true, total: 0, limit: 20, offset: 0, rows: [] };

function signInForTest() {
  const secret = generateSecretKey();
  setSessionNsec(nip19.nsecEncode(secret));
  setStoredNpub(nip19.npubEncode(getPublicKey(secret)));
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("foliosteward:office", "of1");
  localStorage.setItem("foliosteward:lens", "principal");
  window.history.pushState({}, "", "/folio/schedule?lens=principal");
  vi.mocked(listOffices).mockResolvedValue({
    success: true,
    total: 1,
    limit: 20,
    offset: 0,
    rows: [{ id: "of1", name: "Hill House", short: "Hill", principal: "Pat", place: "Vermont", your_roles: ["principal"] }],
  } as never);
  vi.mocked(listProperties).mockResolvedValue({
    ...empty,
    total: 1,
    rows: [{ id: "prp-1", office_id: "of1", name: "North pasture barn", tags: ["Property"] }],
  } as never);
  vi.mocked(listAssets).mockResolvedValue({
    ...empty,
    total: 1,
    rows: [{ id: "as1", office_id: "of1", category: "auto", name: "Land Rover", tags: ["Auto"] }],
  } as never);
  vi.mocked(listBookings).mockResolvedValue(empty as never);
  vi.mocked(listPeople).mockResolvedValue({
    ...empty,
    total: 1,
    rows: [{ id: "p1", office_id: "of1", name: "Ada", role: "", npub: "", notes: "", email: "", phone: "", category: "family", teams: [], rolodex_id: "p1", staff_id: "" }],
  } as never);
  vi.mocked(listOfficeMembers).mockResolvedValue({ success: true, members: [], total: 0, limit: 20, offset: 0 } as never);
  vi.mocked(listPendingOfficeInvites).mockResolvedValue(empty as never);
  vi.mocked(listTasks).mockResolvedValue(empty as never);
  vi.mocked(listSops).mockResolvedValue(empty as never);
  vi.mocked(listZones).mockResolvedValue(empty as never);
  vi.mocked(listDocuments).mockResolvedValue({ ...empty, vault_ready: true, folders: [] } as never);
  vi.mocked(requestBooking).mockReset();
  vi.mocked(confirmBooking).mockReset();
  vi.mocked(cancelBooking).mockReset();
});

describe("Schedule", () => {
  it("opens from the side nav and shows an honest empty state", async () => {
    signInForTest();
    render(<App />);
    expect(await screen.findByRole("heading", { level: 1, name: "Schedule" })).toBeInTheDocument();
    const side = screen.getByRole("navigation", { name: "Folio sections" });
    expect(within(side).getByRole("link", { name: /Schedule/ })).toHaveAttribute("aria-current", "page");
    expect(await screen.findByText("No bookings this month.")).toBeInTheDocument();
    expect(screen.queryByText(/sample/i)).not.toBeInTheDocument();
  });

  it("shows Save errors when Book is incomplete", async () => {
    signInForTest();
    const user = userEvent.setup();
    render(<App />);
    expect(await screen.findByRole("heading", { level: 1, name: "Schedule" })).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "Book" })[0]);
    expect(await screen.findByRole("dialog", { name: "Book asset" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Start is required.");
    expect(screen.getByRole("alert")).toHaveTextContent("End is required.");
    expect(requestBooking).not.toHaveBeenCalled();
  });

  it("shows a conflict on Save and lists pending requests for the principal", async () => {
    signInForTest();
    const user = userEvent.setup();
    vi.mocked(listBookings).mockResolvedValue({
      ...empty,
      total: 1,
      rows: [{
        id: "bkg-1",
        office_id: "of1",
        subject_ref: "folio://office/of1/asset/as1",
        starts_on: today,
        ends_on: today,
        holder_name: "Ada",
        kind: "family_stay",
        status: "requested",
      }],
    } as never);
    vi.mocked(requestBooking).mockRejectedValue(
      new FolioError("tool_input_invalid", "Conflicts with Pat"),
    );
    render(<App />);
    expect(await screen.findByRole("region", { name: "Pending" })).toBeInTheDocument();
    expect(await screen.findByRole("cell", { name: "Ada" })).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "Book" })[0]);
    await user.selectOptions(within(screen.getByRole("dialog", { name: "Book asset" })).getByLabelText("Person"), "p1");
    await user.type(screen.getByLabelText("Start"), today);
    await user.type(screen.getByLabelText("End"), today);
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Conflicts with Pat");
  });

  it("books chosen rooms of a property and names the guests", async () => {
    signInForTest();
    const user = userEvent.setup();
    vi.mocked(listZones).mockResolvedValue({
      ...empty,
      total: 2,
      rows: [
        { id: "zon-1", office_id: "of1", property_id: "prp-1", name: "East Room" },
        { id: "zon-2", office_id: "of1", property_id: "prp-1", name: "West Room" },
      ],
    } as never);
    vi.mocked(listBookings).mockResolvedValue({
      ...empty,
      total: 1,
      rows: [{
        id: "bkg-1", office_id: "of1", subject_ref: "folio://office/of1/property/prp-1", starts_on: today, ends_on: today,
        holder_name: "Ada", guests: ["Bea"], zone_ids: ["zon-1"], rooms: ["East Room"], kind: "family_stay", status: "confirmed",
      }],
    } as never);
    vi.mocked(requestBooking).mockResolvedValue({ success: true, booking: { id: "bkg-2" } } as never);
    render(<App />);
    expect((await screen.findAllByText(/with Bea · East Room/)).length).toBeGreaterThan(0);
    await user.click(screen.getAllByRole("button", { name: "Book" })[0]);
    const form = within(screen.getByRole("dialog", { name: "Book asset" }));
    await user.selectOptions(form.getByLabelText("Asset"), "prp-1");
    await user.click(await form.findByLabelText("West Room"));
    await user.selectOptions(form.getByLabelText("Person"), "p1");
    await user.type(form.getByLabelText("Guests"), "Bea, Cam");
    await user.type(form.getByLabelText("Start"), today);
    await user.type(form.getByLabelText("End"), today);
    await user.click(form.getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect(requestBooking).toHaveBeenCalledWith(expect.objectContaining({
      subject_ref: "folio://office/of1/property/prp-1", zone_ids: ["zon-2"], guests: ["Bea", "Cam"],
    })));
  });

  it("shows the steward maintenance calendar and flags a booking that overlaps a Task", async () => {
    signInForTest();
    localStorage.setItem("foliosteward:lens", "steward");
    window.history.pushState({}, "", "/folio/schedule?lens=steward");
    vi.mocked(listOffices).mockResolvedValue({
      success: true,
      total: 1,
      limit: 20,
      offset: 0,
      rows: [{ id: "of1", name: "Hill House", short: "Hill", principal: "Pat", place: "Vermont", your_roles: ["steward"] }],
    } as never);
    vi.mocked(listTasks).mockResolvedValue({
      ...empty,
      total: 1,
      rows: [{ id: "wo1", office_id: "of1", title: "Yard service", subject: "Land Rover", subject_ref: "folio://office/of1/asset/as1", due: today, status: "open" }],
    } as never);
    vi.mocked(listBookings).mockResolvedValue({
      ...empty,
      total: 1,
      rows: [{
        id: "bkg-1",
        office_id: "of1",
        subject_ref: "folio://office/of1/asset/as1",
        starts_on: today,
        ends_on: today,
        holder_name: "Ada",
        kind: "family_stay",
        status: "confirmed",
      }],
    } as never);
    render(<App />);
    expect(await screen.findByRole("region", { name: "Bookings" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Book" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Pending" })).not.toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Bookings" })).getByText(/Ada · confirmed · Conflict/)).toBeInTheDocument();
  });

  it("shows asset renewals and document expiries on the steward maintenance calendar", async () => {
    signInForTest();
    localStorage.setItem("foliosteward:lens", "steward");
    window.history.pushState({}, "", "/folio/schedule?lens=steward");
    vi.mocked(listOffices).mockResolvedValue({
      success: true,
      total: 1,
      limit: 20,
      offset: 0,
      rows: [{ id: "of1", name: "Hill House", short: "Hill", principal: "Pat", place: "Vermont", your_roles: ["steward"] }],
    } as never);
    vi.mocked(listAssets).mockResolvedValue({
      ...empty,
      total: 1,
      rows: [{ id: "as1", office_id: "of1", category: "auto", name: "Land Rover", tags: ["Auto"], renewal: today }],
    } as never);
    vi.mocked(listDocuments).mockResolvedValue({
      ...empty,
      total: 1,
      vault_ready: true,
      folders: [],
      rows: [{
        id: "doc-1",
        office_id: "of1",
        folder_path: "/Insurance",
        filename: "registration.pdf",
        title: "Vehicle registration",
        category: "other",
        expires_at: today,
      }],
    } as never);
    render(<App />);
    expect(await screen.findByRole("region", { name: "Bookings" })).toBeInTheDocument();
    expect((await screen.findAllByText("Land Rover renewal")).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Vehicle registration").length).toBeGreaterThan(0);
    expect(screen.queryByText("Nothing is scheduled this month.")).not.toBeInTheDocument();
  });

  it("keeps the bookings list when leaving Schedule or switching lens", async () => {
    signInForTest();
    const user = userEvent.setup();
    render(<App />);
    expect(await screen.findByText("No bookings this month.")).toBeInTheDocument();
    const calls = vi.mocked(listBookings).mock.calls.length;
    expect(calls).toBeGreaterThan(0);
    const side = screen.getByRole("navigation", { name: "Folio sections" });
    await user.click(within(side).getByRole("link", { name: /Assets/ }));
    expect(await screen.findByRole("heading", { level: 1, name: "Assets" })).toBeInTheDocument();
    await user.click(within(side).getByRole("link", { name: /Schedule/ }));
    expect(await screen.findByText("No bookings this month.")).toBeInTheDocument();
    expect(vi.mocked(listBookings).mock.calls.length).toBe(calls);
    await user.click(screen.getByRole("button", { name: "Steward" }));
    expect(await screen.findByRole("region", { name: "Bookings" })).toBeInTheDocument();
    expect(vi.mocked(listBookings).mock.calls.length).toBe(calls);
  });

  it("shows an honest empty maintenance state on the steward lens", async () => {
    signInForTest();
    localStorage.setItem("foliosteward:lens", "steward");
    window.history.pushState({}, "", "/folio/schedule?lens=steward");
    render(<App />);
    expect(await screen.findByText("Nothing is scheduled this month.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Book" })).not.toBeInTheDocument();
  });

  it("narrows the calendar by family office, asset and who the work is given to", async () => {
    signInForTest();
    const user = userEvent.setup();
    localStorage.setItem("foliosteward:lens", "steward");
    localStorage.setItem("foliosteward:office", "all");
    window.history.pushState({}, "", "/folio/schedule?lens=steward");
    const office = (id: string, name: string) => ({ id, name, short: name, principal: "Pat", place: "Vermont", your_roles: ["steward"] });
    vi.mocked(listOffices).mockResolvedValue({ ...empty, total: 2, rows: [office("of1", "Hill House"), office("of2", "Lake House")] } as never);
    vi.mocked(listZones).mockResolvedValue({ ...empty, total: 1, rows: [{ id: "zon-1", office_id: "of1", property_id: "prp-1", name: "Loft" }] } as never);
    const task = (id: string, title: string, office_id: string, subject_ref: string, assignee: string) => ({ id, title, office_id, subject_ref, assignee, due: today, status: "open" });
    vi.mocked(listTasks).mockResolvedValue({
      ...empty,
      total: 3,
      rows: [
        task("t1", "Yard service", "of1", "folio://office/of1/asset/as1", "Sam"),
        task("t2", "Sweep the loft", "of1", "folio://office/of1/zone/zon-1", ""),
        task("t3", "Check the dock", "of2", "", "Kim"),
      ],
    } as never);
    vi.mocked(listBookings).mockResolvedValue({
      ...empty,
      total: 1,
      rows: [{ id: "bkg-1", office_id: "of1", subject_ref: "folio://office/of1/property/prp-1", starts_on: today, ends_on: today, holder_name: "Ada", kind: "family_stay", status: "confirmed" }],
    } as never);
    render(<App />);
    const list = await screen.findByRole("region", { name: "Day" });
    const titles = () => within(list).queryAllByRole("listitem").map((row) => row.querySelector("strong")?.textContent);
    expect(titles()).toEqual(["Yard service", "Sweep the loft", "Check the dock", "North pasture barn"]);

    await user.click(screen.getByRole("button", { name: "Filter by family office" }));
    await user.click(screen.getByRole("checkbox", { name: "Lake House, 1" }));
    expect(titles()).toEqual(["Check the dock"]);
    await user.click(screen.getByRole("button", { name: "Clear all" }));

    // The loft is a zone of the barn, so its work is found under the barn.
    await user.click(screen.getByRole("button", { name: "Filter by asset" }));
    await user.click(await screen.findByRole("checkbox", { name: "North pasture barn, 2" }));
    expect(titles()).toEqual(["Sweep the loft", "North pasture barn"]);
    await user.click(screen.getByRole("button", { name: "Clear all" }));

    await user.click(screen.getByRole("button", { name: "Filter by assigned person" }));
    await user.click(screen.getByRole("checkbox", { name: "Nobody yet, 1" }));
    expect(titles()).toEqual(["Sweep the loft"]);
    await user.click(screen.getByRole("checkbox", { name: "Sam, 1" }));
    expect(titles()).toEqual(["Yard service", "Sweep the loft"]);
    expect(screen.getByText(/Bookings are not assigned to anyone/)).toBeInTheDocument();

    // What was ticked for every office does not follow into one of them.
    await user.selectOptions(screen.getByRole("combobox", { name: "Principal / Family Office" }), "of1");
    expect(screen.getByRole("button", { name: "Filter by assigned person" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Filter by family office/ })).not.toBeInTheDocument();
  });

  it("stays on the next month once its bookings arrive, and comes back with Today", async () => {
    signInForTest();
    const user = userEvent.setup();
    render(<App />);
    expect(await screen.findByText("No bookings this month.")).toBeInTheDocument();
    const at = parseIsoDate(today);
    const next = monthLabel(new Date(at.getFullYear(), at.getMonth() + 1, 1));
    const calls = vi.mocked(listBookings).mock.calls.length;
    let answer: (page: never) => void = () => undefined;
    vi.mocked(listBookings).mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }) as never);
    await user.click(screen.getByRole("button", { name: "Next month" }));
    expect(screen.getByRole("heading", { name: next })).toBeInTheDocument();
    await vi.waitFor(() => expect(vi.mocked(listBookings).mock.calls.length).toBe(calls + 1));
    answer(empty as never);
    await vi.waitFor(() => expect(screen.getByRole("group", { name: "Month" })).toHaveAttribute("aria-busy", "false"));
    expect(screen.getByRole("heading", { name: next })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Today" }));
    expect(screen.getByRole("heading", { name: monthLabel(at) })).toBeInTheDocument();
  });

  it("opens the picked day's Task to change it, and an SOP on its page", async () => {
    signInForTest();
    const user = userEvent.setup();
    localStorage.setItem("foliosteward:lens", "steward");
    window.history.pushState({}, "", "/folio/schedule?lens=steward");
    const at = parseIsoDate(today);
    const other = `${today.slice(0, 8)}${at.getDate() === 15 ? "16" : "15"}`;
    const task = { id: "t1", office_id: "of1", title: "Buck the fallen tree", subject: "Land Rover", subject_ref: "folio://office/of1/asset/as1", assignee: "Sam", due: other, status: "open" };
    vi.mocked(listTasks).mockResolvedValue({ ...empty, total: 1, rows: [task] } as never);
    vi.mocked(listSops).mockResolvedValue({ ...empty, total: 1, rows: [{ id: "sop1", office_id: "of1", title: "Renew insurance", next_due: today }] } as never);
    vi.mocked(getByRef).mockResolvedValue({ row: { description: "Keep the rounds." } } as never);
    vi.mocked(saveTask).mockResolvedValue({} as never);
    render(<App />);
    const day = await screen.findByRole("region", { name: "Day" });

    // From the calendar: the Task opens, and its day becomes the picked one.
    await user.click(screen.getByRole("button", { name: "Open Buck the fallen tree" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Edit Task" })).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // From the picked day's list.
    await user.click(within(day).getByRole("button", { name: "Buck the fallen tree" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit Task" });
    expect(await within(dialog).findByDisplayValue("Keep the rounds.")).toBeInTheDocument();
    await user.selectOptions(within(dialog).getByLabelText("Status"), "done");
    const reads = vi.mocked(listTasks).mock.calls.length;
    vi.mocked(listTasks).mockResolvedValue({ ...empty, total: 1, rows: [{ ...task, status: "done" }] } as never);
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(saveTask).toHaveBeenCalledWith({ office_id: "of1", task_id: "t1", status: "done" });
    await vi.waitFor(() => expect(screen.queryByText("Buck the fallen tree")).not.toBeInTheDocument());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(vi.mocked(listTasks).mock.calls.length).toBeGreaterThan(reads);

    await user.click(screen.getByRole("button", { name: "Open Renew insurance" }));
    await vi.waitFor(() => expect(new URLSearchParams(window.location.search).get("sop")).toBe("of1/sop1"));
  });
});
