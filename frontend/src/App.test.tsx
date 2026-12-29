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

describe("site access", () => {
  it("lands strangers on the Welcome page", () => {
    render(<App />);
    expect(screen.getByRole("heading", { name: "FolioSteward" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Cross-Families View" })).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/NpubGate/);
  });

  it("opens Sign in from the Profile avatar and signs out from the same menu", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Profile" }));
    await user.click(screen.getByRole("menuitem", { name: "Sign in" }));
    expect(screen.getByRole("heading", { name: "Sign in to FolioSteward" })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/NpubGate/);

    await user.click(screen.getByRole("button", { name: "Generate a new key" }));
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(screen.getByRole("heading", { name: "Cross-Families View" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Profile" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Profile" }));
    await user.click(screen.getByRole("button", { name: "Sign out" }));
    expect(screen.getByRole("heading", { name: "FolioSteward" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Cross-Families View" })).not.toBeInTheDocument();
  });

  it("sends a stranger who opens the wallet back to Welcome", async () => {
    window.history.pushState({}, "", "/tollbooth");
    render(<App />);
    expect(screen.getByRole("heading", { name: "FolioSteward" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Patron Sign-in" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Wallet" })).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/NpubGate/);
  });
});

describe("navigation", () => {
  it("opens all six surfaces from the header", async () => {
    signInForTest();
    const user = userEvent.setup();
    render(<App />);
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(screen.getByRole("heading", { name: "Cross-Families View" })).toBeInTheDocument();

    await user.click(within(nav).getByRole("link", { name: "Steward" }));
    expect(screen.getByRole("heading", { name: "Cross-Families View" })).toBeInTheDocument();

    await user.click(within(nav).getByRole("link", { name: "Rolodex" }));
    expect(screen.getByRole("heading", { name: "Cross-Families View" })).toBeInTheDocument();

    await user.click(within(nav).getByRole("link", { name: "Decisions" }));
    expect(screen.getByRole("heading", { name: "Cross-Families View" })).toBeInTheDocument();

    await user.click(within(nav).getByRole("link", { name: "Harness" }));
    expect(screen.getByRole("heading", { name: "Bring-Your-Own-AI" })).toBeInTheDocument();

    await user.click(within(nav).getByRole("link", { name: "Tollbooth" }));
    expect(screen.getByRole("heading", { name: "Wallet" })).toBeInTheDocument();

    await user.click(within(nav).getByRole("link", { name: "Principal" }));
    expect(screen.getByRole("heading", { name: "Cross-Families View" })).toBeInTheDocument();
  });
});

describe("principal gallery", () => {
  it("opens Asset Spotlight from a photo card", async () => {
    signInForTest();
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: /Bibury Stone Manor/i }));
    const spotlight = screen.getByRole("region", { name: "Asset Spotlight" });
    expect(within(spotlight).getByRole("heading", { name: "Bibury Stone Manor" })).toBeInTheDocument();
    expect(within(spotlight).getByText(/Cotswold slate roof restoration escrow/i)).toBeInTheDocument();
    expect(within(spotlight).getByRole("link", { name: "Principal" })).toHaveAttribute("href", "/rolodex");
  });

  it("shows Weather and Devices panels on a property", async () => {
    signInForTest();
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: /Bibury Stone Manor/i }));
    const spotlight = screen.getByRole("region", { name: "Asset Spotlight" });
    expect(within(spotlight).getByRole("heading", { name: "Weather" })).toBeInTheDocument();
    expect(within(spotlight).getByRole("heading", { name: "Devices" })).toBeInTheDocument();
    expect(within(spotlight).getByText("air temperature")).toBeInTheDocument();
    expect(within(spotlight).getByText("Hall contact")).toBeInTheDocument();
    expect(within(spotlight).getByText("low_battery")).toBeInTheDocument();
    expect(within(spotlight).queryByText(/9999|rtsp:\/\//i)).not.toBeInTheDocument();
  });
});

describe("rolodex", () => {
  it("filters trusted advisors by category", async () => {
    signInForTest();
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

  it("shows Clergy as Nostr entries with optional notes and custom fields", async () => {
    signInForTest();
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("link", { name: "Rolodex" }));
    await user.click(screen.getByRole("button", { name: "Clergy" }));
    expect(screen.getByText("Family chaplain")).toBeInTheDocument();
    expect(screen.getByText("Parish priest")).toBeInTheDocument();
    expect(screen.getByText("Fr. Edmund Hale")).toBeInTheDocument();
    expect(screen.getByText(/chaplain@bibury.example/)).toBeInTheDocument();
    expect(screen.getByText("Household chapel offices and pastoral counsel.")).toBeInTheDocument();
    expect(screen.getByText("Chapel: Bibury Stone Manor")).toBeInTheDocument();
    expect(screen.queryByLabelText(/email/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/phone/i)).not.toBeInTheDocument();
  });

  it("adds, edits, and deletes a Rolodex entry with notes and key-value pairs", async () => {
    signInForTest();
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("link", { name: "Rolodex" }));
    await user.click(screen.getByRole("button", { name: "Add" }));
    const form = screen.getByRole("region", { name: "Add entry" });
    await user.type(within(form).getByLabelText("Name"), "Canon Test");
    await user.type(within(form).getByLabelText("Role"), "Guest chaplain");
    await user.selectOptions(within(form).getByLabelText("Category"), "Clergy");
    await user.type(within(form).getByLabelText("npub"), "npub1guestchaplainsample00000000000000000000000000");
    await user.type(within(form).getByLabelText("Notes"), "Visiting for Epiphany.");
    await user.click(within(form).getByRole("button", { name: "Add field" }));
    await user.type(within(form).getByLabelText("Field key 1"), "Email");
    await user.type(within(form).getByLabelText("Field value 1"), "optional@example.test");
    await user.click(within(form).getByRole("button", { name: "Save" }));
    expect(screen.getByText("Guest chaplain")).toBeInTheDocument();
    expect(screen.getByText("Visiting for Epiphany.")).toBeInTheDocument();
    expect(screen.getByText("Email: optional@example.test")).toBeInTheDocument();

    const card = screen.getByText("Guest chaplain").closest("article")!;
    await user.click(within(card).getByRole("button", { name: "Edit" }));
    const edit = screen.getByRole("region", { name: "Edit entry" });
    await user.clear(within(edit).getByLabelText("Notes"));
    await user.type(within(edit).getByLabelText("Notes"), "Updated pastoral note.");
    await user.click(within(edit).getByRole("button", { name: "Remove" }));
    await user.click(within(edit).getByRole("button", { name: "Save" }));
    expect(screen.getByText("Updated pastoral note.")).toBeInTheDocument();
    expect(screen.queryByText("Email: optional@example.test")).not.toBeInTheDocument();

    const updated = screen.getByText("Guest chaplain").closest("article")!;
    await user.click(within(updated).getByRole("button", { name: "Delete" }));
    expect(screen.queryByText("Guest chaplain")).not.toBeInTheDocument();
  }, 10000);
});

describe("decisions", () => {
  it("lists sample decisions and filters by status", async () => {
    signInForTest();
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("link", { name: "Decisions" }));
    expect(screen.getByRole("button", { name: "Slate roof restoration escrow" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Holt & Sons retainer" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Chapel roof alms" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Approved" }));
    expect(screen.getByRole("button", { name: "Holt & Sons retainer" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Slate roof restoration escrow" })).not.toBeInTheDocument();
  });

  it("creates, inspects, responds, edits, withdraws, and deletes decisions", async () => {
    signInForTest();
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("link", { name: "Decisions" }));

    await user.click(screen.getByRole("button", { name: "Slate roof restoration escrow" }));
    const detail = screen.getByRole("region", { name: "Decision detail" });
    expect(within(detail).getByText("Who asked")).toBeInTheDocument();
    expect(within(detail).getByText("Who was asked")).toBeInTheDocument();
    expect(within(detail).getByText("2026-12-26 09:14:00Z")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "New" }));
    const form = screen.getByRole("region", { name: "New decision" });
    await user.type(within(form).getByLabelText("Title"), "Mews licence spend");
    await user.type(within(form).getByLabelText("Matter"), "Ridge Mews Falconry");
    await user.type(within(form).getByLabelText("Question"), "Renew the mews licence this month?");
    await user.selectOptions(within(form).getByLabelText("Decider"), "c1");
    await user.click(within(form).getByRole("button", { name: "Save" }));
    expect(screen.getByRole("button", { name: "Mews licence spend" })).toBeInTheDocument();

    const created = screen.getByRole("region", { name: "Decision detail" });
    expect(within(created).getByText(/Fr\. Edmund Hale/)).toBeInTheDocument();
    await user.type(within(created).getByLabelText("Response note"), "Parish supports the renewal.");
    await user.click(within(created).getByRole("button", { name: "Approve" }));
    expect(within(screen.getByRole("region", { name: "Decision detail" })).getByText("Approved")).toBeInTheDocument();
    expect(screen.getByText("Parish supports the renewal.")).toBeInTheDocument();
    expect(screen.getByText("Approve")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Chapel roof alms" }));
    await user.click(screen.getByRole("button", { name: "Edit" }));
    const edit = screen.getByRole("region", { name: "Edit decision" });
    await user.clear(within(edit).getByLabelText("Title"));
    await user.type(within(edit).getByLabelText("Title"), "Chapel fabric grant");
    await user.click(within(edit).getByRole("button", { name: "Save" }));
    expect(screen.getByRole("button", { name: "Chapel fabric grant" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Withdraw" }));
    expect(within(screen.getByRole("region", { name: "Decision detail" })).getByText("Withdrawn")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(screen.queryByRole("button", { name: "Chapel fabric grant" })).not.toBeInTheDocument();
  }, 10000);
});

describe("harness", () => {
  it("selects a playbook walkthrough", async () => {
    signInForTest();
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("link", { name: "Harness" }));
    await user.click(screen.getByRole("button", { name: "90-Day Renewal & Warranty Audit" }));
    expect(screen.getByRole("heading", { name: "90-Day Renewal & Warranty Audit" })).toBeInTheDocument();
    expect(screen.getByText("List renewals by days remaining")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Dispatch Vetted Artisan via CommissionMarket" }));
    expect(screen.getByText("Hold escrow")).toBeInTheDocument();
  });

  it("shows the three FastMCP playbook layers without competitor copy", async () => {
    signInForTest();
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("link", { name: "Harness" }));
    expect(screen.getByRole("heading", { name: "SkillCatalogProvider" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "@mcp.prompt" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "list_playbooks / get_playbook" })).toBeInTheDocument();
    expect(screen.getAllByText(/Claude, Cursor, ChatGPT, and custom agents/i).length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(/estatespace|estate space|lily|competitor|competitive/i);
  });
});

const PUBLIC_ROUTES = ["/", "/welcome", "/signin", "/harness"] as const;
const SIGNED_IN_ROUTES = ["/", "/steward", "/rolodex", "/decisions", "/harness", "/tollbooth", "/profile"] as const;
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

describe("family office scope", () => {
  it("shows every office in Cross-Families view and filters to one Principal", async () => {
    signInForTest();
    const user = userEvent.setup();
    render(<App />);
    expect(screen.getByRole("button", { name: /Bibury Stone Manor/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Rancho San Mateo/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Villa Aurelia/i })).toBeInTheDocument();
    expect(screen.getAllByText("Ashcombe").length).toBeGreaterThan(0);
    expect(screen.getAllByText("San Mateo").length).toBeGreaterThan(0);

    await user.selectOptions(screen.getByLabelText("Principal / Family Office"), "ashcombe");
    expect(screen.getByRole("heading", { name: "Visual Gallery" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Bibury Stone Manor/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Rancho San Mateo/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: "Steward" }));
    expect(screen.getByRole("heading", { name: "Seneschal Workbench" })).toBeInTheDocument();
    expect(screen.getByText("Slate ridge inspection")).toBeInTheDocument();
    expect(screen.queryByText("Return cattle to the barn")).not.toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: "Decisions" }));
    expect(screen.getByRole("button", { name: "Slate roof restoration escrow" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cattle helicopter run" })).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Principal / Family Office"), "all");
    expect(screen.getByRole("heading", { name: "Cross-Families View" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cattle helicopter run" })).toBeInTheDocument();
  });
});

describe("public records", () => {
  it("looks up an Addison County parcel, saves it, and offers a GoodEarth plot", async () => {
    signInForTest();
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("link", { name: "Steward" }));
    await user.click(screen.getByRole("tab", { name: "Property" }));
    expect(screen.getByRole("heading", { name: "Add from public records" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Look up" }));
    expect(await screen.findByText("387-120-11531")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Pick" }));
    expect(screen.getByText("WATSON JOSHUA L")).toBeInTheDocument();
    expect(screen.getByText("Addison County")).toBeInTheDocument();
    expect(screen.getByText("318/456")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Candidate parcel outline" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("button", { name: "Create GoodEarth plot" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Saved parcel outline" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Create GoodEarth plot" }));
    expect(await screen.findByText("GoodEarth plot sample-plot")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "4029 CASE STREET parcel outline" })).toBeInTheDocument();
  });
});

describe("staff allocation", () => {
  it("shows the sample helicopter dispatch and supports staff and dispatch CRUD", async () => {
    signInForTest();
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("link", { name: "Steward" }));
    await user.click(screen.getByRole("tab", { name: "Staff" }));
    expect(screen.getAllByText("Carlo").length).toBeGreaterThan(0);
    expect(screen.getByText("Chief Pilot / Ranch & Air Ops")).toBeInTheDocument();
    expect(screen.getAllByText("Martha").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Henrik").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Elena").length).toBeGreaterThan(0);
    expect(screen.getByText(/Take the helicopter out to Señor Sam's place and get those cows back in the barn/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Add staff" }));
    const staffForm = screen.getByLabelText("Add staff");
    await user.type(within(staffForm).getByLabelText("Name"), "Pia");
    await user.type(within(staffForm).getByLabelText("Role"), "Ranch hand");
    await user.type(within(staffForm).getByLabelText("npub"), "npub1piasample00000000000000000000000000000000pia");
    await user.click(within(staffForm).getByRole("button", { name: "Save" }));
    expect(screen.getByText("Pia")).toBeInTheDocument();

    const pia = screen.getByText("Pia").closest("article")!;
    await user.click(within(pia).getByRole("button", { name: "Edit" }));
    const editStaff = screen.getByLabelText("Edit staff");
    await user.clear(within(editStaff).getByLabelText("Role"));
    await user.type(within(editStaff).getByLabelText("Role"), "Head wrangler");
    await user.click(within(editStaff).getByRole("button", { name: "Save" }));
    expect(screen.getByText("Head wrangler")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "New dispatch" }));
    const dispatchForm = screen.getByLabelText("New dispatch");
    await user.type(within(dispatchForm).getByLabelText("Task"), "Walk the north paddock");
    await user.type(within(dispatchForm).getByLabelText("Estate"), "Rancho San Mateo");
    await user.selectOptions(within(dispatchForm).getByLabelText("Staff"), "carlo");
    await user.click(within(dispatchForm).getByRole("button", { name: "Save" }));
    expect(screen.getByText("Walk the north paddock")).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Status Walk the north paddock"), "In Progress");
    expect(screen.getByLabelText("Status Walk the north paddock")).toHaveValue("In Progress");

    const row = screen.getByText("Walk the north paddock").closest("tr")!;
    await user.click(within(row).getByRole("button", { name: "Edit" }));
    const editDispatch = screen.getByLabelText("Edit dispatch");
    await user.selectOptions(within(editDispatch).getByLabelText("Staff"), "martha");
    await user.click(within(editDispatch).getByRole("button", { name: "Save" }));
    expect(within(screen.getByText("Walk the north paddock").closest("tr")!).getByText("Martha")).toBeInTheDocument();
  });
});

const RAW_FOLIO_ERROR = /Streamable HTTP|Error POSTing|foliosteward_|preview: Horizon|\{"error"/i;

describe("folio error UX", () => {
  it("never shows a raw transport error and labels sample cards when the live folio is unreachable", async () => {
    signInForTest();
    const user = userEvent.setup();
    render(<App />);
    expect(await screen.findByText(/Can't reach the folio right now/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    expect(screen.getByText("Sample folio.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Bibury Stone Manor/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry offices" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Debug/ })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(RAW_FOLIO_ERROR);

    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText(/Can't reach the folio right now/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(RAW_FOLIO_ERROR);
  });

  it("wraps Steward, Rolodex, Decisions, Harness, weather, and devices the same way", async () => {
    signInForTest();
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("link", { name: "Steward" }));
    expect(await screen.findByText("Sample operations queue.")).toBeInTheDocument();
    expect(screen.getByText(/Can't reach the folio right now/)).toBeInTheDocument();
    expect(screen.getByText("Slate ridge inspection")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(RAW_FOLIO_ERROR);

    await user.click(screen.getByRole("link", { name: "Rolodex" }));
    expect(await screen.findByText("Sample Nostr directory.")).toBeInTheDocument();
    expect(screen.getByText("Family-office CPA")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(RAW_FOLIO_ERROR);

    await user.click(screen.getByRole("link", { name: "Decisions" }));
    expect(await screen.findByText("Sample decision ledger.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Slate roof restoration escrow" })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(RAW_FOLIO_ERROR);

    await user.click(screen.getByRole("link", { name: "Harness" }));
    expect(await screen.findByText("Sample playbook catalog.")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(RAW_FOLIO_ERROR);

    await user.click(screen.getByRole("link", { name: "Principal" }));
    await user.click(await screen.findByRole("button", { name: /Bibury Stone Manor/i }));
    const spotlight = screen.getByRole("region", { name: "Asset Spotlight" });
    expect(await within(spotlight).findByText("Sample weather.")).toBeInTheDocument();
    expect(await within(spotlight).findByText("Sample device list.")).toBeInTheDocument();
    expect(within(spotlight).getAllByRole("button", { name: "Retry" }).length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(RAW_FOLIO_ERROR);
  });

  it("keeps the wallet from showing a raw balance error", async () => {
    signInForTest();
    const user = userEvent.setup();
    render(<App />);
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
