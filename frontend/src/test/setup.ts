import "@testing-library/jest-dom/vitest";
import { configureTollbooth } from "@tollbooth-dpyc/web";
import { afterEach, beforeEach } from "vitest";
import { registerFolioI18n } from "../i18n/register.ts";
import { clearHoldings } from "../lib/folioHoldings.ts";
import { forgetFolioSession } from "../lib/folioSession.ts";
import { clearSectionCounts } from "../lib/folioCounts.ts";
import { clearPriceSignals, setPriceModelForTest } from "../lib/usePriceSignals.ts";

const TEST_AUTO_TOOLS = [
  "list_family_offices",
  "list_properties",
  "list_assets",
  "list_work_orders",
  "list_staff",
  "list_dispatches",
  "list_sops",
  "list_budgets",
  "list_expenses",
  "list_people",
  "list_documents",
  "list_playbooks",
  "list_obligations",
  "get_office_services",
  "list_decisions",
  "list_rolodex",
  "list_documents",
  "budget_summary",
];

function cheapTestPrices() {
  setPriceModelForTest({
    status: "ok",
    tools: TEST_AUTO_TOOLS.map((name) => ({
      tool_id: name,
      tool_name: `foliosteward_${name}`,
      price_sats: 1,
      category: "read",
      intent: "",
      priced: true,
    })),
  });
}

await registerFolioI18n();

const store = new Map<string, string>();
const memoryStorage: Storage = {
  get length() {
    return store.size;
  },
  clear() {
    store.clear();
  },
  getItem(key: string) {
    return store.has(key) ? store.get(key)! : null;
  },
  key(index: number) {
    return [...store.keys()][index] ?? null;
  },
  removeItem(key: string) {
    store.delete(key);
  },
  setItem(key: string, value: string) {
    store.set(key, String(value));
  },
};

Object.defineProperty(globalThis, "localStorage", { configurable: true, value: memoryStorage });
Object.defineProperty(window, "localStorage", { configurable: true, value: memoryStorage });

configureTollbooth({
  slug: "foliosteward",
  appName: "FolioSteward",
  mcpUrl: "/mcp",
  operatorUrl: "https://foliosteward-mcp.fastmcp.app",
});

vi.stubGlobal(
  "fetch",
  vi.fn(() => Promise.reject(new Error("preview: Horizon MCP is not connected"))),
);

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: query.includes("prefers-color-scheme: dark"),
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  }),
});

beforeEach(() => {
  cheapTestPrices();
});

afterEach(() => {
  clearPriceSignals();
  clearHoldings();
  forgetFolioSession();
  clearSectionCounts();
});
