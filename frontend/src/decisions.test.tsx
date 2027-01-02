import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { generateSecretKey, getPublicKey, nip19, verifyEvent, type Event } from "nostr-tools";
import { setSessionNsec, setStoredNpub } from "@tollbooth-dpyc/web";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App.tsx";
import type { LiveDecision } from "./lib/mcp.ts";

vi.mock("./lib/mcp.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./lib/mcp.ts")>()),
  listOffices: vi.fn(),
  listPeople: vi.fn(),
  listDecisions: vi.fn(),
  getDecision: vi.fn(),
  saveDecision: vi.fn(),
  requestDecision: vi.fn(),
  collectDecision: vi.fn(),
  withdrawDecision: vi.fn(),
  deleteDecision: vi.fn(),
}));

import {
  collectDecision, deleteDecision, getDecision, listDecisions, listOffices, listPeople, requestDecision, saveDecision, withdrawDecision,
} from "./lib/mcp.ts";

const page = (rows: unknown[]) => ({ success: true, total: rows.length, limit: 100, offset: 0, rows }) as never;
const PAT = nip19.npubEncode(getPublicKey(generateSecretKey()));
const draft: LiveDecision = {
  id: "dec-1", office_id: "of1", title: "Roof", question: "Mend the roof?", options: ["Approve", "Decline", "Defer"],
  requested_by: PAT, decider_npub: PAT, decider_id: "rol-1", status: "pending", urgency: "high", due: "2027-02-01", matter: "Repairs",
};
const asked = { ...draft, requested_at: "2027-01-01T10:00:00Z" };
let me = "";

/** The server's copy. The list shows it, and every call answers with it. */
function serve(row: LiveDecision, role = "steward") {
  vi.mocked(listOffices).mockResolvedValue(page([{ id: "of1", name: "Hill House", short: "Hill", principal: "Sample", place: "Vermont", your_roles: [role] }]));
  const { question: _question, options: _options, ...light } = row;
  vi.mocked(listDecisions).mockResolvedValue(page([light]));
  vi.mocked(getDecision).mockResolvedValue(row);
}

async function openDecision() {
  window.history.pushState({}, "", "/decisions");
  render(<App />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Roof" }));
  const box = await screen.findByRole("dialog", { name: "Roof" });
  await within(box).findByText("Mend the roof?");
  return { user, box };
}

beforeEach(() => {
  vi.clearAllMocks();
  const secret = generateSecretKey();
  me = nip19.npubEncode(getPublicKey(secret));
  setSessionNsec(nip19.nsecEncode(secret));
  setStoredNpub(me);
  vi.mocked(listPeople).mockResolvedValue(page([{ id: "p1", office_id: "of1", name: "Pat", rolodex_id: "rol-1", staff_id: "" }]));
});

describe("Decisions", () => {
  it("files a new decision with the server", async () => {
    serve(draft);
    vi.mocked(listDecisions).mockResolvedValue(page([]));
    vi.mocked(saveDecision).mockResolvedValue(draft);
    window.history.pushState({}, "", "/decisions");
    render(<App />);
    const user = userEvent.setup();
    await screen.findByText("No decisions on this folio yet.");
    // One control only: getByRole throws if the empty page repeats it.
    await user.click(screen.getByRole("button", { name: "New decision" }));
    const box = await screen.findByRole("dialog", { name: "New decision" });
    await user.type(within(box).getByLabelText("Title"), "Roof");
    await user.type(within(box).getByLabelText("Question"), "Mend the roof?");
    expect(within(box).getByRole("button", { name: "Save" })).toBeDisabled();
    await user.click(within(box).getByRole("combobox", { name: "Who decides" }));
    await user.click(await within(box).findByRole("option", { name: /Pat/ }));
    await user.click(within(box).getByRole("button", { name: "Save" }));
    expect(saveDecision).toHaveBeenCalledWith({
      office_id: "of1", title: "Roof", question: "Mend the roof?", options: "Approve, Decline, Defer", decider_id: "rol-1", matter: "", urgency: "medium", due: "",
    });
    expect(await screen.findByRole("button", { name: "Ask" })).toBeInTheDocument();
    expect(listDecisions).toHaveBeenCalledTimes(2);
  });

  it("sends only what an edit changed", async () => {
    serve(draft);
    vi.mocked(saveDecision).mockResolvedValue({ ...draft, due: "" });
    const { user, box } = await openDecision();
    await user.click(within(box).getByRole("button", { name: "Edit" }));
    await user.clear(screen.getByLabelText("Due"));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(saveDecision).toHaveBeenCalledWith({ office_id: "of1", decision_id: "dec-1", due: "" });
  });

  it("asks, then keeps the question as it was asked", async () => {
    serve(draft);
    vi.mocked(requestDecision).mockResolvedValue(asked);
    const { user, box } = await openDecision();
    expect(within(box).queryByRole("button", { name: "Check for an answer" })).toBeNull();
    await user.click(within(box).getByRole("button", { name: "Ask" }));
    expect(await within(box).findByRole("status")).toHaveTextContent("Sent to Pat by Secure Courier.");
    await user.click(within(box).getByRole("button", { name: "Edit" }));
    expect(screen.queryByLabelText("Question")).toBeNull();
    expect(screen.getByLabelText("Due")).toBeInTheDocument();
  });

  it("checks for the answer and says when there is none", async () => {
    serve(asked);
    vi.mocked(collectDecision).mockResolvedValueOnce(asked).mockResolvedValueOnce({
      ...asked, status: "approved", response_choice: "Approve", response_note: "Before spring.", responded_at: "2027-01-02T10:00:00Z", signed_event_id: "e1",
    });
    const { user, box } = await openDecision();
    expect(within(box).queryByRole("button", { name: "Approve" })).toBeNull();
    await user.click(within(box).getByRole("button", { name: "Check for an answer" }));
    expect(await within(box).findByRole("status")).toHaveTextContent("No answer yet.");
    await user.click(within(box).getByRole("button", { name: "Check for an answer" }));
    expect(await within(box).findByText("Before spring.")).toBeInTheDocument();
    expect(within(box).queryByRole("button", { name: "Edit" })).toBeNull();
  });

  it("lets the decider answer with their own signature, even with no right to edit", async () => {
    serve({ ...asked, decider_npub: me }, "advisor");
    vi.mocked(collectDecision).mockResolvedValue({ ...asked, decider_npub: me, status: "declined", response_choice: "Decline" });
    const { user, box } = await openDecision();
    expect(within(box).queryByRole("button", { name: "Edit" })).toBeNull();
    await user.type(within(box).getByLabelText("Note with your answer"), "Too dear.");
    await user.click(within(box).getByRole("button", { name: "Decline" }));
    await waitFor(() => expect(collectDecision).toHaveBeenCalled());
    const [id, event] = vi.mocked(collectDecision).mock.calls[0] as [string, Event];
    expect(id).toBe("dec-1");
    expect(verifyEvent(event)).toBe(true);
    expect(event.kind).toBe(24244);
    expect(JSON.parse(event.content)).toEqual({ request_id: "dec-1", question: "Mend the roof?", choice: "Decline", note: "Too dear." });
  });

  it("asks before it withdraws or deletes", async () => {
    serve(asked);
    vi.mocked(withdrawDecision).mockResolvedValue({ ...asked, status: "withdrawn" });
    vi.mocked(deleteDecision).mockRejectedValueOnce(new Error("down")).mockResolvedValue({ success: true });
    const { user, box } = await openDecision();
    await user.click(within(box).getByRole("button", { name: "Withdraw" }));
    expect(withdrawDecision).not.toHaveBeenCalled();
    await user.click(within(screen.getByRole("dialog", { name: "Withdraw this question?" })).getByRole("button", { name: "Withdraw" }));
    expect(await within(box).findByText("Withdrawn")).toBeInTheDocument();
    await user.click(within(box).getByRole("button", { name: "Delete" }));
    const sure = screen.getByRole("dialog", { name: "Delete this decision?" });
    await user.click(within(sure).getByRole("button", { name: "Delete decision" }));
    expect(await within(sure).findByRole("alert")).toBeInTheDocument();
    await user.click(within(sure).getByRole("button", { name: "Delete decision" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});
