import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import App from "./App.tsx";

beforeEach(() => {
  localStorage.clear();
  document.documentElement.setAttribute("data-theme", "light");
  document.documentElement.style.colorScheme = "light";
  window.history.pushState({}, "", "/");
});

describe("Welcome photographs", () => {
  it("shows the six estate photographs without live account figures", () => {
    render(<App />);

    expect(screen.getByRole("heading", { name: "Welcome" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Playbooks" })).toBeInTheDocument();

    const hero = screen.getByRole("img", { name: "Manor house and garden" });
    expect(hero).toHaveAttribute("src", "/images/houses.jpg");
    expect(hero).toHaveAttribute("width", "1152");
    expect(hero).toHaveAttribute("height", "864");
    expect(hero).toHaveAttribute("loading", "eager");

    const expected = [
      ["/images/yachts.jpg", "Yacht at anchor", "Yachts"],
      ["/images/planes.jpg", "Private jet on a country strip", "Planes"],
      ["/images/autos.jpg", "Classic coupe on a gravel drive", "Autos"],
      ["/images/golf.jpg", "Golf green in morning mist", "Golf"],
      ["/images/falconry.jpg", "Falcon on a gloved hand", "Falconry"],
    ] as const;

    for (const [src, alt, label] of expected) {
      const photo = screen.getByRole("img", { name: alt });
      expect(photo).toHaveAttribute("src", src);
      expect(photo).toHaveAttribute("width", "1152");
      expect(photo).toHaveAttribute("height", "864");
      expect(photo).toHaveAttribute("loading", "lazy");
      expect(screen.getByText(label)).toBeInTheDocument();
    }

    expect(screen.getByText("Houses")).toBeInTheDocument();
    expect(document.querySelectorAll(".welcome-page img")).toHaveLength(6);
    expect(document.body.textContent).not.toMatch(/NpubGate/);
    expect(document.body.textContent).not.toMatch(/Bibury Stone Manor|Ashcombe|Sample folio/);
    expect(document.body.textContent).not.toMatch(/\$[\d,]+|\d+\s+(houses|yachts|planes|autos)/i);
  });
});
