import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { generateSecretKey, getPublicKey, nip19 } from "nostr-tools";
import { setSessionNsec, setStoredNpub } from "@tollbooth-dpyc/web";
import { beforeEach, describe, expect, it } from "vitest";
import App from "./App.tsx";

function signInForTest() {
  const secret = generateSecretKey();
  setSessionNsec(nip19.nsecEncode(secret));
  setStoredNpub(nip19.npubEncode(getPublicKey(secret)));
}

beforeEach(() => {
  localStorage.clear();
  document.documentElement.setAttribute("data-theme", "light");
  document.documentElement.style.colorScheme = "light";
  window.history.pushState({}, "", "/");
});

describe("theme", () => {
  it("follows the system until the Profile menu stores a pick", async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(screen.queryByRole("radio", { name: /light/i })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Profile" }));
    expect(screen.getByText("Appearance")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /^dark$/i })).toHaveAttribute("aria-checked", "true");
    await user.click(screen.getByRole("radio", { name: /light/i }));
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    expect(localStorage.getItem("foliosteward:theme")).toBe("light");
    await user.click(screen.getByRole("radio", { name: /dark/i }));
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(localStorage.getItem("foliosteward:theme")).toBe("dark");
  });

  it("persists text size and scales the root font", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Profile" }));
    await user.click(screen.getByRole("radio", { name: "Large text" }));
    expect(localStorage.getItem("foliosteward:text-size")).toBe("large");
    expect(document.documentElement.style.fontSize).toBe("112.5%");
    await user.click(screen.getByRole("radio", { name: "Standard text" }));
    expect(localStorage.getItem("foliosteward:text-size")).toBe("standard");
    expect(document.documentElement.style.fontSize).toBe("");
  });
});

describe("site access", () => {
  it("lands strangers on the Welcome page", () => {
    render(<App />);
    expect(screen.getByRole("heading", { name: "Welcome" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Cross-Families View" })).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/NpubGate/);
    expect(document.body.textContent).not.toMatch(/Bibury Stone Manor|Ashcombe|Sample folio/);
  });

  it("opens Sign in from the Profile avatar and signs out from the same menu", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Profile" }));
    await user.click(screen.getAllByRole("link", { name: "Sign in" }).find((link) => link.classList.contains("site-menu-item"))!);
    expect(screen.getByRole("heading", { name: "Sign in to FolioSteward" })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/NpubGate/);

    await user.click(screen.getByRole("button", { name: "Generate a new key" }));
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(screen.getByRole("heading", { name: "Assets" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Profile" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Profile" }));
    await user.click(screen.getByRole("button", { name: "Sign out" }));
    expect(screen.getByRole("heading", { name: "Welcome" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Cross-Families View" })).not.toBeInTheDocument();
  });

  it("sends a stranger who opens the wallet back to Welcome", async () => {
    window.history.pushState({}, "", "/tollbooth");
    render(<App />);
    expect(screen.getByRole("heading", { name: "Welcome" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Patron Sign-in" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Wallet" })).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/NpubGate/);
  });
});

describe("navigation", () => {
  it("opens the signed-in surfaces from the header", async () => {
    signInForTest();
    const user = userEvent.setup();
    render(<App />);
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(screen.getByRole("heading", { name: "Assets" })).toBeInTheDocument();

    await user.click(within(nav).getByRole("link", { name: "Folio" }));
    expect(screen.getByRole("heading", { name: "Assets" })).toBeInTheDocument();

    await user.click(within(nav).getByRole("link", { name: "People" }));
    expect(screen.getByRole("heading", { name: "People" })).toBeInTheDocument();

    await user.click(within(nav).getByRole("link", { name: "Decisions" }));
    expect(screen.getByRole("heading", { name: "Decisions" })).toBeInTheDocument();

    await user.click(within(nav).getByRole("link", { name: "Reporting" }));
    expect(screen.getByRole("heading", { name: "Reporting" })).toBeInTheDocument();
    expect(within(nav).queryByRole("link", { name: "Deadlines" })).not.toBeInTheDocument();

    await user.click(within(nav).getByRole("link", { name: "Vault" }));
    expect(screen.getByRole("heading", { name: "Vault" })).toBeInTheDocument();

    await user.click(within(nav).getByRole("link", { name: "Sources" }));
    expect(screen.getByRole("heading", { name: "Sources" })).toBeInTheDocument();

    await user.click(within(nav).getByRole("link", { name: "Harness" }));
    expect(screen.getByRole("heading", { level: 1, name: "Harness" })).toBeInTheDocument();

    for (const link of within(nav).getAllByRole("link")) {
      expect(link.querySelector("[aria-hidden] svg")).not.toBeNull();
    }
    expect(within(nav).queryByRole("link", { name: "Tollbooth" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Profile" }));
    await user.click(screen.getByRole("link", { name: "Tollbooth" }));
    expect(screen.getByRole("heading", { name: "Tollbooth" })).toBeInTheDocument();

    await user.click(within(nav).getByRole("link", { name: "Folio" }));
    expect(screen.getByRole("heading", { name: "Assets" })).toBeInTheDocument();
    expect(within(nav).queryByRole("link", { name: "Principal" })).not.toBeInTheDocument();
    expect(within(nav).queryByRole("link", { name: "Steward" })).not.toBeInTheDocument();
  });

  it("keeps the family-office select in the signed-in header and theme controls in Profile", async () => {
    signInForTest();
    const user = userEvent.setup();
    render(<App />);
    expect(screen.getByLabelText("Principal / Family Office")).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: /^light$/i })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Profile" }));
    expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
    expect(screen.getByText("Appearance")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /^light$/i })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /^dark$/i })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /standard/i })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /imperial/i })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /metric/i })).toBeInTheDocument();
  });

  it("stores the Profile units pick", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Profile" }));
    await user.click(screen.getByRole("radio", { name: /metric/i }));
    expect(localStorage.getItem("foliosteward:units")).toBe("metric");
    await user.click(screen.getByRole("radio", { name: /imperial/i }));
    expect(localStorage.getItem("foliosteward:units")).toBe("imperial");
  });
});

describe("principal gallery", () => {
  it("shows an honest error and no sample cards when the live folio cannot be read", async () => {
    signInForTest();
    render(<App />);
    expect((await screen.findAllByText(/Can't reach the folio right now/)).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: /Bibury Stone Manor/i })).not.toBeInTheDocument();
    expect(screen.queryByText("Sample folio.")).not.toBeInTheDocument();
  });
});

describe("harness", () => {
  it("says why the page exists, how a request travels, and how to start, without competitor names", async () => {
    signInForTest();
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("link", { name: "Harness" }));
    expect(screen.getByText(/^With FolioSteward™, you and your asset manager steward/)).toBeInTheDocument();
    const journey = screen.getByRole("figure", { name: "How one request travels" });
    const steps = within(journey).getAllByRole("listitem").map((step) => step.textContent);
    expect(steps).toHaveLength(6);
    expect(steps[0]).toMatch(/^You to Your AI: .*You ask/);
    expect(steps[2]).toMatch(/^FolioSteward to Your AI: /);
    expect(steps[3]).toMatch(/^Your AI and You: /);
    expect(screen.getByText("https://foliosteward-mcp.fastmcp.app/mcp")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/SkillCatalogProvider|@mcp\.prompt|SKILL\.md/);
    expect(document.body.textContent).not.toMatch(/estatespace|estate space|lily|competitor|competitive/i);
  });

  it("tells a guest honestly, with a Retry, when the playbooks cannot be read", async () => {
    window.history.pushState({}, "", "/harness");
    render(<App />);
    expect(screen.getByText(/^With FolioSteward™, you and your asset manager steward/)).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Retry" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Playbook")).not.toBeInTheDocument();
  });
});

const PUBLIC_ROUTES = ["/", "/welcome", "/signin", "/harness"] as const;
const SIGNED_IN_ROUTES = ["/", "/steward", "/people", "/decisions", "/harness", "/tollbooth", "/profile"] as const;
const COMPETITOR_LEAK = /estatespace|estate space|\blily\b|competitor|competitive analysis|compared with/i;

describe("public site copy", () => {
  it("does not leak competitor names on any public surface", () => {
    for (const path of PUBLIC_ROUTES) {
      window.history.pushState({}, "", path);
      const { unmount } = render(<App />);
      expect(document.body.textContent).not.toMatch(COMPETITOR_LEAK);
      expect(document.body.textContent).not.toMatch(/NpubGate/);
      unmount();
    }
  });

  it("does not leak competitor names on signed-in surfaces", () => {
    signInForTest();
    for (const path of SIGNED_IN_ROUTES) {
      window.history.pushState({}, "", path);
      const { unmount } = render(<App />);
      expect(document.body.textContent).not.toMatch(COMPETITOR_LEAK);
      expect(document.body.textContent).not.toMatch(/NpubGate/);
      unmount();
    }
  });
});

const RAW_FOLIO_ERROR = /Streamable HTTP|Error POSTing|foliosteward_|preview: Horizon|\{"error"/i;
const SAMPLE = /Bibury Stone Manor|Rancho San Mateo|Villa Aurelia|Ashcombe|Sample folio|Sample operations|Sample weather|Sample device|Slate ridge inspection|Family-office CPA/;

describe("folio error UX", () => {
  it("never shows a raw transport error or sample cards when the live folio is unreachable", async () => {
    signInForTest();
    const user = userEvent.setup();
    render(<App />);
    expect((await screen.findAllByText(/Can't reach the folio right now/)).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: "Retry" }).length).toBeGreaterThan(0);
    expect(screen.queryByText("Sample folio.")).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(SAMPLE);
    expect(screen.queryByRole("button", { name: "Retry offices" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Debug/ })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(RAW_FOLIO_ERROR);

    await user.click(screen.getAllByRole("button", { name: "Retry" })[0]);
    expect((await screen.findAllByText(/Can't reach the folio right now/)).length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(RAW_FOLIO_ERROR);
  });

  it("wraps Steward, People, Decisions, and Harness the same way", async () => {
    signInForTest();
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: "Steward" }));
    expect((await screen.findAllByText(/Can't reach the folio right now/)).length).toBeGreaterThan(0);
    expect(screen.queryByText("Sample operations queue.")).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(SAMPLE);
    expect(document.body.textContent).not.toMatch(RAW_FOLIO_ERROR);

    await user.click(screen.getByRole("link", { name: "People" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("People could not be loaded.");
    expect(screen.queryByText("Can't reach the folio right now.")).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(SAMPLE);
    expect(document.body.textContent).not.toMatch(RAW_FOLIO_ERROR);

    await user.click(screen.getByRole("link", { name: "Decisions" }));
    expect((await screen.findAllByText(/Can't reach the folio right now/)).length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(SAMPLE);
    expect(document.body.textContent).not.toMatch(RAW_FOLIO_ERROR);

    await user.click(screen.getByRole("link", { name: "Harness" }));
    expect((await screen.findAllByText(/Can't reach the folio right now/)).length).toBeGreaterThan(0);
    expect(screen.queryByText("Sample playbook catalog.")).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(RAW_FOLIO_ERROR);
  });

  it("keeps the wallet from showing a raw balance error", async () => {
    signInForTest();
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Profile" }));
    await user.click(screen.getByRole("link", { name: "Tollbooth" }));
    expect(await screen.findByRole("heading", { name: "Wallet" })).toBeInTheDocument();
    expect(await screen.findByRole("alert")).toHaveTextContent(/Can't reach the folio right now/);
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(RAW_FOLIO_ERROR);
  });
});

describe("tollbooth patron view", () => {
  it("shows the signed-in wallet with balances and tranches and no sign-in form", async () => {
    signInForTest();
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Profile" }));
    await user.click(screen.getByRole("link", { name: "Tollbooth" }));
    expect(screen.getByRole("heading", { name: "Wallet" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Balance" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Statement" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Cottage purse/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Family seat/i })).toBeInTheDocument();
    expect(screen.getByText("100")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Patron Sign-in" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Generate a new key" })).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/NpubGate/);
  });
});
