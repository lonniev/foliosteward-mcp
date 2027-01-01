import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PropertyWeather, type SiteRead } from "./components/PropertyWeather.tsx";
import { ALMANAC, STATION } from "./data/weather.fixture.ts";
import type { PropertySite } from "./lib/mcp.ts";

vi.mock("@tollbooth-dpyc/web/react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tollbooth-dpyc/web/react")>()),
  useAppShell: () => ({ session: { signedIn: true } }),
  useUnits: () => "imperial",
}));

const retry = vi.fn();
const siteWith = (extra: Partial<PropertySite>): SiteRead => ({
  data: { success: true, property_id: "prp-1", ref: "", parcel: null, terrain: null, soil: null, climate: null, plot_id: "map-1", errors: {}, ...extra },
  failed: false, loading: false, retry,
});
const station = {
  data: { success: true, station: { station_id: "s1", name: "TheDellie" }, readings: STATION },
  failed: false, fault: null, loading: false, retry: () => undefined,
};
const show = (site: SiteRead, plotId = "map-1", preloaded: Parameters<typeof PropertyWeather>[0]["preloaded"] = station) =>
  render(<PropertyWeather propertyId="prp-1" propertyName="Panton Cottage" officeId="of1" plotId={plotId} canWrite preloaded={preloaded} site={site} />);

const link = () => screen.queryByRole("link", { name: "Open in GoodEarth" });

beforeEach(() => retry.mockClear());

describe("property weather dashboard", () => {
  it("shows the station, the days ahead, and a way into GoodEarth", async () => {
    show(siteWith({ climate: ALMANAC }));
    const now = within(screen.getByRole("region", { name: "At the station now" }));
    for (const label of ["Humidity", "Wind", "Pressure", "Rain today", "Sun strength", "Soil moisture, 2"]) {
      expect(now.getByText(label)).toBeInTheDocument();
    }
    expect(screen.getByText("18 °F")).toBeInTheDocument();
    expect(screen.getByText(/Pressure falls 0.10 inHg in three hours/)).toBeInTheDocument();
    expect(link()).toHaveAttribute("href", "https://goodearth.tollbooth-dpyc.com/#/almanac?block=map-1");
    const days = within(screen.getByRole("region", { name: "Forecast" }));
    expect(days.getAllByRole("button")).toHaveLength(14);
    await userEvent.click(days.getAllByRole("button")[1]);
    expect(days.getByText(/Snow, high 28°, low 15°/)).toBeInTheDocument();
  });

  it("still shows the forecast when the station does not answer", () => {
    show(siteWith({ climate: ALMANAC }), "map-1", { ...station, data: null, failed: true, fault: "refused", message: "The weather could not be read. No station." });
    expect(screen.getByRole("alert")).toHaveTextContent("No station.");
    expect(screen.getByRole("region", { name: "Forecast" })).toBeInTheDocument();
  });

  it("offers to connect GoodEarth, not a link that leads nowhere", () => {
    show(siteWith({ site_code: "goodearth_connect" }));
    expect(link()).toBeNull();
    expect(screen.getByRole("button", { name: "Connect GoodEarth" })).toBeInTheDocument();
  });

  it("says when GoodEarth needs credits, and reads again on request", async () => {
    show(siteWith({ site_code: "insufficient_balance" }));
    expect(screen.getByText("The forecast needs more credits in your GoodEarth account.")).toBeInTheDocument();
    expect(link()).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it("names the missing plot when none is linked", () => {
    show(siteWith({ plot_id: "" }), "");
    expect(link()).toBeNull();
    expect(screen.getByText(/Link this property to a GoodEarth plot/)).toBeInTheDocument();
    expect(screen.getByText("Humidity")).toBeInTheDocument();
  });
});
