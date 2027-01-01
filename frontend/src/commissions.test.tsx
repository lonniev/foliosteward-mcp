import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { generateSecretKey, getPublicKey, nip19 } from "nostr-tools";
import { setSessionNsec, setStoredNpub } from "@tollbooth-dpyc/web";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App.tsx";

vi.mock("./lib/mcp.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./lib/mcp.ts")>()),
  listOffices: vi.fn(),
  listAssets: vi.fn(),
  listProperties: vi.fn(),
  listTasks: vi.fn(),
  listPeople: vi.fn(),
  listVendors: vi.fn(),
  listZones: vi.fn(),
  listCommissions: vi.fn(),
  saveCommission: vi.fn(),
  deleteCommission: vi.fn(),
}));

import {
  FolioError, deleteCommission, listAssets, listCommissions, listOffices, listPeople, listProperties, listTasks, listVendors, listZones,
  saveCommission, type CommissionRow,
} from "./lib/mcp.ts";

const page = (rows: unknown[], more = {}) => ({ success: true, total: rows.length, limit: 20, offset: 0, rows, ...more }) as never;
const MARKET = "https://commissionmarket.tollbooth-dpyc.com/commissions/";
const STATUARY: CommissionRow = {
  id: "com-1", office_id: "of1", task_id: "t1", title: "Statuary for the Upper Gardens", status: "claimed",
  created_on: "2027-01-05", due: "2027-06-01", href: `${MARKET}t1`, named_here: false,
  subject_ref: "folio://office/of1/property/prp-1", subject: "Panton Cottage",
  people: [{ ref: "folio://office/of1/vendor/v1", name: "Ada Sculptor", npub: "npub1ada" }, { ref: "folio://office/of1/staff/s1", name: "Lee" }],
};

async function open(role = "principal") {
  vi.mocked(listOffices).mockResolvedValue(page([{ id: "of1", name: "Home", short: "Home", principal: "L", place: "VT", your_roles: [role] }]));
  const secret = generateSecretKey();
  setSessionNsec(nip19.nsecEncode(secret));
  setStoredNpub(nip19.npubEncode(getPublicKey(secret)));
  window.history.pushState({}, "", "/folio/commissions?lens=steward");
  render(<App />);
  return screen.findByRole("region", { name: "Commissions" });
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  localStorage.setItem("foliosteward:office", "of1");
  for (const read of [listAssets, listTasks, listPeople, listVendors, listZones]) vi.mocked(read).mockResolvedValue(page([]));
  vi.mocked(listProperties).mockResolvedValue(page([{ id: "prp-1", office_id: "of1", name: "Panton Cottage" }]));
  vi.mocked(listCommissions).mockResolvedValue(page([STATUARY]));
  vi.mocked(saveCommission).mockResolvedValue({ success: true, commission: STATUARY });
  vi.mocked(deleteCommission).mockResolvedValue();
});

describe("the Commissions page", () => {
  it("lists what is commissioned, and reads no assets or Tasks to do it", async () => {
    const list = await open();
    const row = within(list).getByRole("row", { name: /Statuary/ });
    expect(within(row).getByRole("link", { name: STATUARY.title })).toHaveAttribute("href", `${MARKET}t1`);
    for (const text of ["Panton Cottage", "Ada Sculptor, Lee", "2027-01-05", "2027-06-01", "In progress"]) {
      expect(within(row).getByText(text)).toBeInTheDocument();
    }
    expect(within(list).getByRole("link", { name: "New commission" })).toHaveAttribute("href", `${MARKET}new?ref=folio%3A%2F%2Foffice%2Fof1`);
    expect(listAssets).not.toHaveBeenCalled();
    expect(listProperties).not.toHaveBeenCalled();
    expect(listTasks).not.toHaveBeenCalled();
  });

  it("relates one from nothing but its link", async () => {
    vi.mocked(listCommissions).mockResolvedValue(page([]));
    const list = await open();
    expect(within(list).getByText("Nothing commissioned yet.")).toBeInTheDocument();
    await userEvent.click(within(list).getByRole("button", { name: "Relate" }));
    const form = await screen.findByRole("dialog", { name: "Relate a commission" });
    expect(within(form).queryByLabelText("Title")).toBeNull();
    await userEvent.type(within(form).getByLabelText("CommissionMarket link"), `${MARKET}t1`);
    await userEvent.click(within(form).getByRole("combobox", { name: "For" }));
    await userEvent.click(await within(form).findByRole("option", { name: /Panton Cottage/ }));
    await userEvent.click(within(form).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(saveCommission).toHaveBeenCalledWith({ office_id: "of1", market_url: `${MARKET}t1`, subject_ref: STATUARY.subject_ref }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("asks for a title and dates only when CommissionMarket cannot give them", async () => {
    vi.mocked(saveCommission).mockRejectedValueOnce(new FolioError("", "CommissionMarket could not be read, so give the commission a title."));
    const list = await open();
    await userEvent.click(within(list).getByRole("button", { name: "Relate" }));
    const form = await screen.findByRole("dialog", { name: "Relate a commission" });
    await userEvent.type(within(form).getByLabelText("CommissionMarket link"), `${MARKET}t2`);
    await userEvent.click(within(form).getByRole("button", { name: "Save" }));
    await userEvent.type(await within(form).findByLabelText("Title"), "Gate");
    await userEvent.click(within(form).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(saveCommission).toHaveBeenLastCalledWith({ office_id: "of1", market_url: `${MARKET}t2`, title: "Gate", created_on: "", due: "" }));
  });

  it("changes who is on one, but not whoever claimed it, and asks before it stops tracking", async () => {
    const list = await open();
    await userEvent.click(within(list).getByRole("button", { name: `Edit ${STATUARY.title}` }));
    const form = await screen.findByRole("dialog", { name: STATUARY.title });
    expect(within(form).queryByRole("button", { name: "Remove Ada Sculptor" })).toBeNull();
    await userEvent.click(within(form).getByRole("button", { name: "Stop tracking" }));
    const ask = await screen.findByRole("dialog", { name: "Stop tracking this commission?" });
    expect(deleteCommission).not.toHaveBeenCalled();
    await userEvent.click(within(ask).getByRole("button", { name: "Cancel" }));
    await userEvent.click(within(form).getByRole("button", { name: "Remove Lee" }));
    await userEvent.click(within(form).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(saveCommission).toHaveBeenCalledWith({ office_id: "of1", commission_id: "com-1", people: "" }));
  });

  it("offers no removal for one that would only list itself again", async () => {
    vi.mocked(listCommissions).mockResolvedValue(page([{ ...STATUARY, id: undefined, named_here: true }]));
    const list = await open();
    await userEvent.click(within(list).getByRole("button", { name: `Edit ${STATUARY.title}` }));
    const form = await screen.findByRole("dialog", { name: STATUARY.title });
    expect(within(form).queryByRole("button", { name: "Stop tracking" })).toBeNull();
  });

  it("keeps the list and offers to connect when TaskBooth is not connected", async () => {
    vi.mocked(listCommissions).mockResolvedValue(page([{ ...STATUARY, status: undefined }], { market_error_code: "taskbooth_connect" }));
    const list = await open();
    expect(within(list).getByText(STATUARY.title)).toBeInTheDocument();
    expect(within(list).getByRole("button", { name: "Connect TaskBooth" })).toBeInTheDocument();
  });

  it("shows staff the list with nothing to change", async () => {
    const list = await open("staff");
    expect(within(list).getByText(STATUARY.title)).toBeInTheDocument();
    for (const name of ["Relate", `Edit ${STATUARY.title}`]) expect(within(list).queryByRole("button", { name })).toBeNull();
    expect(within(list).queryByRole("link", { name: "New commission" })).toBeNull();
  });
});
