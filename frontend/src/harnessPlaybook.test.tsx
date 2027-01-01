import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { generateSecretKey, getPublicKey, nip19 } from "nostr-tools";
import { setSessionNsec, setStoredNpub } from "@tollbooth-dpyc/web";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App.tsx";
import { playbookMarkdown } from "./pages/Harness.tsx";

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
  it("renders the visitor demo playbook as Markdown with an ordered list", async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(screen.getByText(/Demo playbook catalog for visitors/)).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Playbook"), "Dispatch Vetted Artisan via CommissionMarket");
    const article = document.querySelector("article.playbook");
    expect(article?.querySelector(".tb-md")).not.toBeNull();
    expect(article?.querySelector("ol")).not.toBeNull();
    expect(screen.getByRole("heading", { name: "Dispatch Vetted Artisan via CommissionMarket" })).toBeInTheDocument();
    expect(screen.getByText("Pick a vetted specialist.")).toBeInTheDocument();
    expect(article?.textContent).not.toMatch(/`/);
    expect(screen.getByRole("button", { name: "Claude" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cursor" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "ChatGPT" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Custom agent" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cursor" }));
    expect(screen.getByText("Cursor reads the same SKILL.md playbooks.")).toBeInTheDocument();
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

  it("builds Markdown from steps when a catalog row has no body", () => {
    expect(
      playbookMarkdown({
        id: "legacy",
        title: "Legacy",
        summary: "Keep the steps.",
        steps: ["Call `foliosteward_list_vendors`."],
      }),
    ).toContain("1. Call `foliosteward_list_vendors`.");
  });
});
