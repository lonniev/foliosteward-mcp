import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { generateSecretKey, getPublicKey, nip19 } from "nostr-tools";
import { getLanguage, setLanguage, setSessionNsec, setStoredNpub } from "@tollbooth-dpyc/web";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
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

describe("Welcome languages", () => {
  afterEach(() => setLanguage("en"));

  it.each([
    ["Français", "fr", "Bienvenue", "Se connecter"],
    ["Español", "es", "Bienvenida", "Iniciar sesión"],
    ["日本語", "ja", "ようこそ", "サインイン"],
    ["中文", "zh", "欢迎", "登录"],
    ["हिन्दी", "hi", "स्वागत है", "साइन इन करें"],
  ])("reads in %s once it is chosen, and remembers it", async (name, code, title, signIn) => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name }));
    expect(await screen.findByRole("heading", { level: 1, name: title })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: signIn })).toBeInTheDocument();
    expect(within(screen.getByRole("navigation")).getByRole("link", { name: title })).toBeInTheDocument();
    expect(screen.getByRole("button", { name })).toHaveAttribute("aria-pressed", "true");
    for (const words of ["Steward workbench", "Sovereign estate", "Houses", "Open the folio"]) {
      expect(document.querySelector("main")!.textContent).not.toContain(words);
    }
    expect(screen.queryByRole("img", { name: "Yacht at anchor" })).not.toBeInTheDocument();
    await waitFor(() => expect(document.documentElement.lang).toBe(code));
    expect(localStorage.getItem("tollbooth:language")).toContain(code);
  });

  it("is changed on the Profile page, and the account menu stays small", async () => {
    const secret = generateSecretKey();
    setSessionNsec(nip19.nsecEncode(secret));
    setStoredNpub(nip19.npubEncode(getPublicKey(secret)));
    const user = userEvent.setup();
    window.history.pushState({}, "", "/profile");
    render(<App />);
    const chooser = await screen.findByRole("group", { name: "Language" });
    await user.click(screen.getByRole("button", { name: "Profile" }));
    expect(screen.getAllByRole("group", { name: "Language" })).toEqual([chooser]);
    await user.click(within(chooser).getByRole("button", { name: "Français" }));
    await waitFor(() => expect(getLanguage()).toBe("fr"));
  });
});
