import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import {
  bootstrapTheme,
  captureGlobalErrors,
  configureDebugLog,
  configureTollbooth,
} from "@tollbooth-dpyc/web";
import { ErrorBoundary } from "@tollbooth-dpyc/web/react";
import App from "./App.tsx";
import "./i18n/register.ts";
import "./index.css";

configureTollbooth({
  slug: "foliosteward",
  appName: "FolioSteward",
  mcpUrl: (import.meta.env.VITE_MCP_URL as string) || "/mcp",
  operatorUrl: "https://foliosteward-mcp.fastmcp.app",
  quietTools: ["service_status", "check_balance"],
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
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
