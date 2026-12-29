import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { generateSecretKey, getPublicKey, nip19 } from "nostr-tools";
import { setSessionNsec, setStoredNpub } from "@tollbooth-dpyc/web";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App.tsx";

vi.mock("./lib/mcp.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./lib/mcp.ts")>();
  return {
    ...actual,
    listOffices: vi.fn(),
    listObligations: vi.fn(),
    listProperties: vi.fn(),
    runReport: vi.fn(),
  };
});

import { listObligations, listOffices, listProperties, runReport } from "./lib/mcp.ts";

function signInForTest() {
  const secret = generateSecretKey();
  setSessionNsec(nip19.nsecEncode(secret));
  setStoredNpub(nip19.npubEncode(getPublicKey(secret)));
}

beforeEach(() => {
  localStorage.clear();
  window.history.pushState({}, "", "/");
  vi.mocked(listOffices).mockResolvedValue({
    success: true,
    total: 1,
    limit: 20,
    offset: 0,
    rows: [{ id: "off-1", name: "Hill House", short: "Hill", principal: "Pat", place: "Vermont" }],
  });
  vi.mocked(listObligations).mockResolvedValue({
    success: true,
    total: 1,
    limit: 50,
    offset: 0,
    rows: [{
      id: "fl-hire",
      title: "New hire report",
      obligation_type: "new_hire_report",
      jurisdiction_level: "state",
      jurisdiction_code: "FL",
      source_url: "https://servicesforemployers.floridarevenue.com/Pages/how_to_report.aspx",
      source_title: "New hire reporting for employers",
      verified: false,
      review: "unverified",
      as_of: "2026-12-29",
    }],
  });
  vi.mocked(listProperties).mockResolvedValue({ success: true, total: 0, limit: 20, offset: 0, rows: [] });
  vi.mocked(runReport).mockResolvedValue({
    success: true,
    report: "deadline_calendar",
    title: "Jurisdiction deadline calendar",
    principle: "FolioSteward prepares inputs and flags questions.",
    format: "json",
    total: 1,
    limit: 50,
    offset: 0,
    rows: [{ due: "2026-04-30", title: "Quarterly unemployment wage report", jurisdiction: "VT", status: "verified" }],
    gaps: [],
    questions: ["Which of these dates apply?"],
  });
});

describe("reporting pages", () => {
  it("sends a stranger away from Sources", () => {
    window.history.pushState({}, "", "/sources");
    render(<App />);
    expect(screen.getByRole("heading", { name: "FolioSteward" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Sources" })).not.toBeInTheDocument();
  });

  it("shows obligation rows with review flags and no sample folio", async () => {
    signInForTest();
    window.history.pushState({}, "", "/sources");
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Sources" })).toBeInTheDocument();
    expect(await screen.findByText("New hire report")).toBeInTheDocument();
    expect(screen.getByText("Unverified")).toBeInTheDocument();
    expect(screen.getByText("2026-12-29").className).toMatch(/num/);
    expect(document.body.textContent).not.toMatch(/NpubGate|Sample folio|Bibury/);
  });

  it("does not call a failed office load an empty folio", async () => {
    signInForTest();
    vi.mocked(listOffices).mockRejectedValue(new Error("failed to fetch"));
    window.history.pushState({}, "", "/reporting");
    render(<App />);
    expect(await screen.findByText(/Can't reach the folio right now/)).toBeInTheDocument();
    expect(screen.queryByText("No family office yet.")).not.toBeInTheDocument();
  });

  it("asks for one office, then previews a deadline report", async () => {
    signInForTest();
    const user = userEvent.setup();
    window.history.pushState({}, "", "/deadlines");
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Deadlines" })).toBeInTheDocument();
    expect(await screen.findByText("Choose one family office to prepare a report.")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Principal / Family Office"), "off-1");
    await user.click(await screen.findByRole("button", { name: "Prepare" }));
    expect(await screen.findByText("Quarterly unemployment wage report")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/\{"success"/);
  });
});
