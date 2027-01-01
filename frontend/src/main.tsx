import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import {
  bootstrapTheme,
  captureGlobalErrors,
  configureDebugLog,
  configureTollbooth,
  getStoredNpub,
} from "@tollbooth-dpyc/web";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { ErrorBoundary } from "@tollbooth-dpyc/web/react";
import App from "./App.tsx";
import { folioPersistOptions, queryClient } from "./lib/folioQuery.ts";
import "./i18n/register.ts";
import "./index.css";

configureTollbooth({
  slug: "foliosteward",
  appName: "FolioSteward",
  mcpUrl: (import.meta.env.VITE_MCP_URL as string) || "/mcp",
  operatorUrl: "https://foliosteward-mcp.fastmcp.app",
  quietTools: ["service_status", "check_balance"],
  // The playbooks are open to everyone, so they are read without an npub: a guest, or a lapsed sign-in, still gets them.
  extraBootstrapTools: ["list_playbooks", "get_playbook"],
});

configureDebugLog({ persist: true });
captureGlobalErrors();
bootstrapTheme("system");

const crash = {
  root: "page stack",
  title: "display",
  message: "muted",
  detail: "card-2 mono",
  actions: "nav-row",
  chip: "chip",
};

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary classNames={crash}>
      <PersistQueryClientProvider client={queryClient} persistOptions={folioPersistOptions(getStoredNpub())}>
        <App />
      </PersistQueryClientProvider>
    </ErrorBoundary>
  </StrictMode>,
);
