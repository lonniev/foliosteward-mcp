import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import App from "./App.tsx";

beforeEach(() => {
  localStorage.clear();
  document.documentElement.setAttribute("data-theme", "light");
  document.documentElement.style.colorScheme = "light";
  window.history.pushState({}, "", "/");
});

describe("theme", () => {
  it("defaults to light and persists a dark toggle", async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    await user.click(screen.getByRole("radio", { name: /dark/i }));
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(localStorage.getItem("foliosteward:theme")).toBe("dark");
    await user.click(screen.getByRole("radio", { name: /light/i }));
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    expect(localStorage.getItem("foliosteward:theme")).toBe("light");
  });
});

describe("navigation", () => {
  it("opens all five surfaces from the header", async () => {
    const user = userEvent.setup();
    render(<App />);
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(screen.getByRole("heading", { name: "Visual Gallery" })).toBeInTheDocument();

    await user.click(within(nav).getByRole("link", { name: "Steward" }));
    expect(screen.getByRole("heading", { name: "Seneschal Workbench" })).toBeInTheDocument();

    await user.click(within(nav).getByRole("link", { name: "Rolodex" }));
    expect(screen.getByRole("heading", { name: "Family Governance" })).toBeInTheDocument();

    await user.click(within(nav).getByRole("link", { name: "Harness" }));
    expect(screen.getByRole("heading", { name: "Bring-Your-Own-AI" })).toBeInTheDocument();

    await user.click(within(nav).getByRole("link", { name: "Overview" }));
    expect(screen.getByRole("heading", { name: "FolioSteward" })).toBeInTheDocument();

    await user.click(within(nav).getByRole("link", { name: "Principal" }));
    expect(screen.getByRole("heading", { name: "Visual Gallery" })).toBeInTheDocument();
  });
});

describe("principal gallery", () => {
  it("opens Asset Spotlight from a photo card", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: /Bibury Stone Manor/i }));
    const spotlight = screen.getByRole("region", { name: "Asset Spotlight" });
    expect(within(spotlight).getByRole("heading", { name: "Bibury Stone Manor" })).toBeInTheDocument();
    expect(within(spotlight).getByText(/Cotswold slate roof restoration escrow/i)).toBeInTheDocument();
    expect(within(spotlight).getByRole("link", { name: "Principal" })).toHaveAttribute("href", "/rolodex");
  });
});

describe("rolodex", () => {
  it("filters trusted advisors by category", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("link", { name: "Rolodex" }));
    expect(screen.getByText("Family-office CPA")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Legal" }));
    expect(screen.getByText("Maritime counsel")).toBeInTheDocument();
    expect(screen.queryByText("Family-office CPA")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Banks" }));
    expect(screen.getByText("Private banking")).toBeInTheDocument();
    expect(screen.queryByText("Maritime counsel")).not.toBeInTheDocument();
  });
});

describe("harness", () => {
  it("selects a playbook walkthrough", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("link", { name: "Harness" }));
    await user.click(screen.getByRole("button", { name: "90-Day Renewal & Warranty Audit" }));
    expect(screen.getByRole("heading", { name: "90-Day Renewal & Warranty Audit" })).toBeInTheDocument();
    expect(screen.getByText("List renewals by days remaining")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Dispatch Vetted Artisan via CommissionMarket" }));
    expect(screen.getByText("Hold escrow")).toBeInTheDocument();
  });
});
