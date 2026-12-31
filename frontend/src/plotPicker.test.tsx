import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PlotPicker } from "./components/PlotPicker.tsx";

const { listGoodEarthPlots } = vi.hoisted(() => ({ listGoodEarthPlots: vi.fn() }));
vi.mock("./lib/mcp.ts", async (load) => ({ ...(await load<typeof import("./lib/mcp.ts")>()), listGoodEarthPlots }));

describe("PlotPicker", () => {
  it("offers the plots foliosteward_list_goodearth_plots returns, by plot_id", async () => {
    // The row as domain._plot_row writes it; tests/test_schema_gaps.py holds the server to plot_id.
    listGoodEarthPlots.mockResolvedValue({
      success: true, total: 1, limit: 50, offset: 0,
      rows: [{ plot_id: "map-mtgjwprp", name: "Frogdale Farm", example: false, station_id: "", station_name: "", groups: [] }],
    });
    render(<PlotPicker officeId="of1" value="" onChange={() => {}} />);
    expect(await screen.findByRole("option", { name: "Frogdale Farm" })).toHaveValue("map-mtgjwprp");
  });
});
