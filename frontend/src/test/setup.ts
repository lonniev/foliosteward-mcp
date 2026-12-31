import "@testing-library/jest-dom/vitest";
import { configureTollbooth } from "@tollbooth-dpyc/web";
import { afterEach } from "vitest";
import { registerFolioI18n } from "../i18n/register.ts";
import { clearHoldings } from "../lib/folioHoldings.ts";
import { clearSectionCounts } from "../lib/folioCounts.ts";
import { clearQueryCache } from "../lib/queryCache.ts";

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

afterEach(() => {
  clearQueryCache();
  clearHoldings();
  clearSectionCounts();
});
