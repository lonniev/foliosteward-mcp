import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { generateSecretKey, getPublicKey, nip19 } from "nostr-tools";
import { setLanguage, setSessionNsec, setStoredNpub } from "@tollbooth-dpyc/web";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App.tsx";
import { en } from "./i18n/en.ts";

vi.mock("./lib/mcp.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./lib/mcp.ts")>();
  return {
    ...actual,
    listOffices: vi.fn(),
    listPlaybooks: vi.fn(),
    getPlaybook: vi.fn(),
    listProperties: vi.fn(),
    listAssets: vi.fn(),
    listTasks: vi.fn(),
  };
});

import { getPlaybook, listAssets, listOffices, listPlaybooks, listProperties, listTasks } from "./lib/mcp.ts";

function signInForTest() {
  const secret = generateSecretKey();
  setSessionNsec(nip19.nsecEncode(secret));
  setStoredNpub(nip19.npubEncode(getPublicKey(secret)));
}

const LIVE_BODY = `# Dispatch Vetted Artisan

FolioSteward prepares inputs.

1. Call \`foliosteward_list_vendors\` with \`office_id\`.
2. Call \`taskbooth_draft_task\` with \`idea\` and \`kind\` \`commission\`.

\`\`\`
taskbooth_post_task
\`\`\`

[FolioSteward](https://foliosteward.tollbooth-dpyc.com)

<script>window.__playbookXss = 1</script>
[bad](javascript:alert(1))
`;

beforeEach(() => {
  localStorage.clear();
  document.documentElement.setAttribute("data-theme", "light");
  window.history.pushState({}, "", "/harness");
  vi.mocked(listOffices).mockResolvedValue({ success: true, total: 0, limit: 20, offset: 0, rows: [] });
  vi.mocked(listPlaybooks).mockResolvedValue({ success: true, total: 0, limit: 20, offset: 0, rows: [] });
  vi.mocked(getPlaybook).mockResolvedValue({ id: "dispatch-artisan", title: "Dispatch Artisan", summary: "Dispatch a vetted artisan.", body: LIVE_BODY });
  vi.mocked(listProperties).mockResolvedValue({ success: true, total: 0, limit: 20, offset: 0, rows: [] });
  vi.mocked(listAssets).mockResolvedValue({ success: true, total: 0, limit: 20, offset: 0, rows: [] });
  vi.mocked(listTasks).mockResolvedValue({ success: true, total: 0, limit: 20, offset: 0, rows: [] });
});

describe("harness playbooks", () => {
  it("lets a guest find the page from Welcome and read the real playbooks", async () => {
    vi.mocked(listPlaybooks).mockResolvedValue({
      success: true, total: 2, limit: 100, offset: 0,
      rows: [
        { id: "get-started", title: "Get Started", summary: "Welcome a new person." },
        { id: "care-for-boats", title: "Care For Boats", summary: "Start looking after a boat." },
      ],
    });
    vi.mocked(getPlaybook).mockImplementation(async (id) => ({ id, title: id, summary: "", body: `# Guide ${id}\n\n1. Ask where she lies.` }));
    window.history.pushState({}, "", "/");
    const user = userEvent.setup();
    render(<App />);
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(within(nav).getAllByRole("link").map((link) => link.textContent)).toEqual(["Welcome", "Harness"]);
    await user.click(within(nav).getByRole("link", { name: "Harness" }));
    expect(screen.getByRole("heading", { level: 1, name: "Harness" })).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Guide get-started" })).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Playbook"), "Care For Boats");
    expect(await screen.findByRole("heading", { name: "Guide care-for-boats" })).toBeInTheDocument();
    expect(document.querySelector("article.playbook ol")).not.toBeNull();
    expect(document.body.textContent).not.toMatch(/demo|sign in to read/i);
    expect(listOffices).not.toHaveBeenCalled();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    await user.click(screen.getByRole("button", { name: "Copy the request" }));
    expect(writeText).toHaveBeenCalledWith('Use FolioSteward\'s "Care For Boats" playbook to help me.');
    expect(await screen.findByText("Copied", { selector: "button" })).toBeInTheDocument();
  });

  it("renders a live playbook body with step lists, code chips, and a fenced block", async () => {
    signInForTest();
    vi.mocked(listPlaybooks).mockResolvedValue({
      success: true,
      total: 1,
      limit: 20,
      offset: 0,
      rows: [
        {
          id: "dispatch-artisan",
          title: "Dispatch Artisan",
          summary: "Dispatch a vetted artisan.",
        },
      ],
    });
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Dispatch Vetted Artisan" })).toBeInTheDocument();
    const article = document.querySelector("article.playbook");
    expect(article?.querySelector("ol")).not.toBeNull();
    expect(article?.querySelectorAll("ol li")).toHaveLength(2);
    const chips = [...(article?.querySelectorAll("code") ?? [])].map((node) => node.textContent);
    expect(chips).toEqual(expect.arrayContaining(["foliosteward_list_vendors", "office_id", "taskbooth_draft_task"]));
    expect(article?.querySelector("pre code")?.textContent).toMatch(/taskbooth_post_task/);
    expect(article?.textContent).not.toMatch(/`foliosteward_list_vendors`/);
    expect(article?.querySelector('a[href="https://foliosteward.tollbooth-dpyc.com"]')).toHaveTextContent("FolioSteward");
  });

  it("sanitizes playbook Markdown so scripts and javascript links never run", async () => {
    signInForTest();
    vi.mocked(listPlaybooks).mockResolvedValue({
      success: true,
      total: 1,
      limit: 20,
      offset: 0,
      rows: [
        {
          id: "dispatch-artisan",
          title: "Dispatch Artisan",
          summary: "Dispatch a vetted artisan.",
        },
      ],
    });
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Dispatch Vetted Artisan" })).toBeInTheDocument();
    expect(document.querySelector("article.playbook script")).toBeNull();
    expect(document.querySelector('article.playbook a[href^="javascript:"]')).toBeNull();
    expect((window as unknown as { __playbookXss?: number }).__playbookXss).toBeUndefined();
    expect(screen.queryByRole("link", { name: "bad" })).not.toBeInTheDocument();
  });

  it("lists every page of the catalog and opens the one chosen", async () => {
    signInForTest();
    const user = userEvent.setup();
    const row = (n: number) => ({ id: `p-${n}`, title: `Playbook ${n}`, summary: `About ${n}.` });
    vi.mocked(listPlaybooks).mockImplementation(async (offset = 0) => ({
      success: true, total: 3, limit: 2, offset, rows: [row(1), row(2), row(3)].slice(offset, offset + 2),
    }));
    vi.mocked(getPlaybook).mockImplementation(async (id) => {
      if (id === "p-2") throw new Error("down");
      return { id, title: id, summary: "", body: `Body of ${id}` };
    });
    render(<App />);
    expect(await screen.findByText("Body of p-1")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Playbook"), "Playbook 3");
    expect(await screen.findByText("Body of p-3")).toBeInTheDocument();
    expect(screen.queryByText("Body of p-1")).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Playbook"), "Playbook 2");
    expect(await screen.findByRole("button", { name: /try again|retry/i })).toBeInTheDocument();
  });

  it.each([
    ["fr", "Gardez l’IA que vous utilisez déjà.", "Aide-moi avec le playbook « Care For Boats » de FolioSteward."],
    ["es", "Trae la IA que ya usas.", "Ayúdame con el playbook «Care For Boats» de FolioSteward."],
    ["ja", "いつもの AI をそのまま使えます。", "FolioSteward の「Care For Boats」プレイブックを使って手伝って。"],
    ["zh", "用您已有的 AI 就好。", "请用 FolioSteward 的“Care For Boats”手册来帮我。"],
    ["hi", "वही AI साथ लाएँ जो आप पहले से इस्तेमाल करते हैं।", "FolioSteward की \"Care For Boats\" प्लेबुक से मेरी मदद करो।"],
  ] as const)("reads in %s, and says the playbooks are in English", async (code, lead, request) => {
    vi.mocked(listPlaybooks).mockResolvedValue({
      success: true, total: 1, limit: 100, offset: 0, rows: [{ id: "care-for-boats", title: "Care For Boats", summary: "Start looking after a boat." }],
    });
    vi.mocked(getPlaybook).mockResolvedValue({ id: "care-for-boats", title: "Care For Boats", summary: "", body: "# Guide" });
    render(<App />);
    expect(await screen.findByText('Use FolioSteward\'s "Care For Boats" playbook to help me.')).toBeInTheDocument();
    const ours = Object.entries(en).filter(([key]) => key.startsWith("harness.") && key !== "harness.playbook").map(([, words]) => words);
    await act(() => setLanguage(code));
    try {
      expect(screen.getByText(lead)).toBeInTheDocument();
      expect(screen.getByText(request)).toBeInTheDocument();
      expect(screen.getByRole("figure").querySelectorAll("li")).toHaveLength(6);
      const main = document.querySelector("main")!.textContent!;
      expect(ours.filter((words) => words.length > 8 && main.includes(words))).toEqual([]);
      expect(document.querySelector("article.playbook")).toHaveAttribute("lang", "en");
    } finally {
      await act(() => setLanguage("en"));
    }
    expect(screen.queryByText(/written in English/)).not.toBeInTheDocument();
  });
});
