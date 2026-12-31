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
    listProperties: vi.fn(),
    listAssets: vi.fn(),
    listWorkOrders: vi.fn(),
  };
});

import { listAssets, listOffices, listPlaybooks, listProperties, listWorkOrders } from "./lib/mcp.ts";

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
  vi.mocked(listProperties).mockResolvedValue({ success: true, total: 0, limit: 20, offset: 0, rows: [] });
  vi.mocked(listAssets).mockResolvedValue({ success: true, total: 0, limit: 20, offset: 0, rows: [] });
  vi.mocked(listWorkOrders).mockResolvedValue({ success: true, total: 0, limit: 20, offset: 0, rows: [] });
});

describe("harness playbooks", () => {
  it("renders the visitor demo playbook as Markdown with an ordered list", async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(screen.getByText(/Demo playbook catalog for visitors/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Dispatch Vetted Artisan via CommissionMarket" }));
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
          steps: ["Call `foliosteward_list_vendors` with `office_id`."],
          body: LIVE_BODY,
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
          steps: [],
          body: LIVE_BODY,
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
