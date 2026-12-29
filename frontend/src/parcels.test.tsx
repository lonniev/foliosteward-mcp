import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FolioError } from "./lib/mcp.ts";
import { PublicRecordsFlow } from "./components/PublicRecordsFlow.tsx";

vi.mock("./office.tsx", () => ({
  useOffice: () => ({ scope: "office-1", offices: [{ id: "office-1", name: "Home" }] }),
}));

vi.mock("./lib/mcp.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./lib/mcp.ts")>();
  return {
    ...actual,
    lookupParcel: vi.fn(),
    locateAddress: vi.fn(),
    saveUserDrawnBoundary: vi.fn(),
  };
});

vi.mock("./components/BoundaryMap.tsx", () => ({
  BoundaryMap: () => <div>Property map</div>,
  boundaryGeometry: () => null,
}));

import { locateAddress, lookupParcel } from "./lib/mcp.ts";

describe("parcel lookup states", () => {
  beforeEach(() => {
    vi.mocked(lookupParcel).mockReset();
    vi.mocked(locateAddress).mockReset();
  });

  it("shows needs funding when GoodEarth balance is empty", async () => {
    vi.mocked(lookupParcel).mockRejectedValue(new FolioError("insufficient_balance", "Needs funding."));
    render(<PublicRecordsFlow onSaved={() => undefined} />);
    await userEvent.type(screen.getByLabelText("Description"), "Middlebury VT");
    await userEvent.click(screen.getByRole("button", { name: "Look up" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Needs funding.");
    expect(screen.queryByText(/insufficient/i)).toBeNull();
  });

  it("shows the parcel outage and keeps the address from the Census fallback", async () => {
    vi.mocked(lookupParcel).mockRejectedValue(new FolioError("parcel_unavailable", "Parcel service not available. Try later."));
    vi.mocked(locateAddress).mockResolvedValue({
      success: true,
      status: "ok",
      message: "One address matches.",
      match: { matched_address: "10 Main Street, Middlebury, VT", lon: -73.1, lat: 44.0, state: "VT", county: "Addison County" },
    });
    render(<PublicRecordsFlow onSaved={() => undefined} />);
    await userEvent.type(screen.getByLabelText("Description"), "10 Main Street, Middlebury, VT");
    await userEvent.click(screen.getByRole("button", { name: "Look up" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Parcel service not available. Try later.");
    expect(await screen.findByText("Address: 10 Main Street, Middlebury, VT")).toBeTruthy();
    expect(locateAddress).toHaveBeenCalled();
  });
});
