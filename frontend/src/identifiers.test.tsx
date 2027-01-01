import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AssetForm } from "./components/AssetForm.tsx";
import * as mcp from "./lib/mcp.ts";
import type { LiveAsset } from "./lib/mcp.ts";

vi.mock("./office.tsx", () => ({ useOffice: () => ({ scope: "off-1", offices: [{ id: "off-1" }] }) }));

const jeep: LiveAsset = { id: "ast-1", office_id: "off-1", category: "auto", tags: ["Auto"], name: "Field jeep" };
const SAMPLE_VIN = "1M8GDM9AXKP042788";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function saving() {
  return vi.spyOn(mcp, "saveAsset").mockResolvedValue({ success: true, asset: jeep });
}

describe("asset identifiers", () => {
  it("saves an identifier the steward adds", async () => {
    const save = saving();
    render(<AssetForm initial={{ ...jeep, identifiers: [] }} onSaved={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Add identifier" }));
    fireEvent.change(screen.getByLabelText("Identifier 1"), { target: { value: SAMPLE_VIN } });
    fireEvent.click(screen.getByRole("button", { name: "Save asset" }));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0][0].identifiers).toEqual([{ kind: "vin", value: SAMPLE_VIN }]);
  });

  it("leaves stored identifiers alone when they were not edited", async () => {
    const save = saving();
    render(<AssetForm initial={{ ...jeep, identifiers: [{ kind: "vin", value: SAMPLE_VIN }] }} onSaved={() => undefined} />);
    expect((screen.getByLabelText("Identifier 1") as HTMLInputElement).value).toBe(SAMPLE_VIN);
    fireEvent.click(screen.getByRole("button", { name: "Save asset" }));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0][0]).not.toHaveProperty("identifiers");
  });

  it("offers no editor for a light row, whose identifiers are unknown", () => {
    render(<AssetForm initial={jeep} onSaved={() => undefined} />);
    expect(screen.queryByRole("button", { name: "Add identifier" })).toBeNull();
  });
});
