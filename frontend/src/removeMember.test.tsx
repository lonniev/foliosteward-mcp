import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callTool } from "@tollbooth-dpyc/web";
import { RemoveMemberDialog } from "./components/RemoveMemberDialog.tsx";
import type { OfficeMember } from "./lib/mcp.ts";

// Mocked at the tool call, so the real reading of each answer is what runs.
vi.mock("@tollbooth-dpyc/web", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tollbooth-dpyc/web")>()),
  callTool: vi.fn(),
}));

const member = { member_npub: "npub1member", role: "steward" } as OfficeMember;
const removed = vi.fn();
const closed = vi.fn();
const press = () => userEvent.click(screen.getByRole("button", { name: "Remove member" }));
const sent = (nonce: string) => ["remove_group_member", { group_id: "o1", member_npub: "npub1member", step_up_nonce: nonce }];

describe("removing an office member", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(callTool).mockReset();
    render(<RemoveMemberDialog officeId="o1" member={member} role="Steward" onRemoved={removed} onClose={closed} />);
  });

  it("removes at once when the request is signed", async () => {
    expect(callTool).not.toHaveBeenCalled();
    vi.mocked(callTool).mockResolvedValue({ success: true, removed: true });
    await press();
    await waitFor(() => expect(closed).toHaveBeenCalled());
    expect(removed).toHaveBeenCalledTimes(1);
  });

  it("waits for the reply to the message, then sends its nonce back", async () => {
    vi.mocked(callTool)
      .mockResolvedValueOnce({ success: false, status: "step_up_required", nonce: "amber-lantern" })
      .mockResolvedValueOnce({ success: false, status: "pending", nonce: "amber-lantern" })
      .mockResolvedValueOnce({ success: true, removed: true });
    await press();
    expect(await screen.findByText(/We sent you a message/)).toBeInTheDocument();
    await press();
    expect(await screen.findByText(/has not arrived yet/)).toBeInTheDocument();
    expect(removed).not.toHaveBeenCalled();
    await press();
    await waitFor(() => expect(removed).toHaveBeenCalledTimes(1));
    expect(vi.mocked(callTool).mock.calls).toEqual([sent(""), sent("amber-lantern"), sent("amber-lantern")]);
  });

  it("starts over with a fresh message after a refusal", async () => {
    vi.mocked(callTool)
      .mockResolvedValueOnce({ success: false, status: "step_up_required", nonce: "amber-lantern" })
      .mockResolvedValueOnce({ success: false, error: "That confirmation expired." })
      .mockResolvedValueOnce({ success: true });
    await press();
    await screen.findByText(/We sent you a message/);
    await press();
    await waitFor(() => expect(callTool).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole("button", { name: "Remove member" })).toBeEnabled());
    await press();
    await waitFor(() => expect(removed).toHaveBeenCalled());
    expect(vi.mocked(callTool).mock.calls[2]).toEqual(sent(""));
  });
});
