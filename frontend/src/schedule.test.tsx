import { render, screen, within } from "@testing-library/react";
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
  };
});

vi.mock("./lib/usePriceSignals.ts", () => ({
  usePriceSignals: () => ({ ready: true, mayAutoCall: () => true }),
  setPriceModelForTest: () => undefined,
  clearPriceSignals: () => undefined,
}));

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
  requestBooking,
} from "./lib/mcp.ts";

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
    expect(await screen.findByText("No bookings in this range.")).toBeInTheDocument();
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
        starts_on: "2026-12-31",
        ends_on: "2026-12-31",
        holder_name: "Ada",
        kind: "family_stay",
        status: "requested",
      }],
    } as never);
    vi.mocked(requestBooking).mockRejectedValue(
      new FolioError("tool_input_invalid", "Conflicts with Pat from 2026-12-31 to 2026-12-31"),
    );
    render(<App />);
    expect(await screen.findByText("Pending")).toBeInTheDocument();
    expect(await screen.findByRole("cell", { name: "Ada" })).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "Book" })[0]);
    await user.selectOptions(screen.getByLabelText("Person"), "p1");
    await user.type(screen.getByLabelText("Start"), "2026-12-31");
    await user.type(screen.getByLabelText("End"), "2026-12-31");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Conflicts with Pat");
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
      rows: [{ id: "wo1", office_id: "of1", title: "Yard service", subject: "Land Rover", subject_ref: "folio://office/of1/asset/as1", due: "2026-12-31", status: "open" }],
    } as never);
    vi.mocked(listBookings).mockResolvedValue({
      ...empty,
      total: 1,
      rows: [{
        id: "bkg-1",
        office_id: "of1",
        subject_ref: "folio://office/of1/asset/as1",
        starts_on: "2026-12-30",
        ends_on: "2026-12-31",
        holder_name: "Ada",
        kind: "family_stay",
        status: "confirmed",
      }],
    } as never);
    render(<App />);
    expect(await screen.findByText("Maintenance")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Book" })).not.toBeInTheDocument();
    expect(screen.queryByText("Pending")).not.toBeInTheDocument();
    expect(await screen.findByText(/Ada · confirmed · Conflict/)).toBeInTheDocument();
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
      rows: [{ id: "as1", office_id: "of1", category: "auto", name: "Land Rover", tags: ["Auto"], renewal: "2026-12-31" }],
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
        expires_at: "2026-12-31",
      }],
    } as never);
    render(<App />);
    expect(await screen.findByText("Maintenance")).toBeInTheDocument();
    expect((await screen.findAllByText("Land Rover renewal")).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Vehicle registration").length).toBeGreaterThan(0);
    expect(screen.queryByText("No maintenance in this range.")).not.toBeInTheDocument();
  });

  it("keeps the bookings list when leaving Schedule or switching lens", async () => {
    signInForTest();
    const user = userEvent.setup();
    render(<App />);
    expect(await screen.findByText("No bookings in this range.")).toBeInTheDocument();
    const calls = vi.mocked(listBookings).mock.calls.length;
    expect(calls).toBeGreaterThan(0);
    const side = screen.getByRole("navigation", { name: "Folio sections" });
    await user.click(within(side).getByRole("link", { name: /Assets/ }));
    expect(await screen.findByRole("heading", { level: 1, name: "Assets" })).toBeInTheDocument();
    await user.click(within(side).getByRole("link", { name: /Schedule/ }));
    expect(await screen.findByText("No bookings in this range.")).toBeInTheDocument();
    expect(vi.mocked(listBookings).mock.calls.length).toBe(calls);
    await user.click(screen.getByRole("button", { name: "Steward" }));
    expect(await screen.findByText("Maintenance")).toBeInTheDocument();
    expect(vi.mocked(listBookings).mock.calls.length).toBe(calls);
  });

  it("shows an honest empty maintenance state on the steward lens", async () => {
    signInForTest();
    localStorage.setItem("foliosteward:lens", "steward");
    window.history.pushState({}, "", "/folio/schedule?lens=steward");
    render(<App />);
    expect(await screen.findByText("No maintenance in this range.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Book" })).not.toBeInTheDocument();
  });
});
