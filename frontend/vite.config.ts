import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { viteStaticCopy } from "vite-plugin-static-copy";
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { agentGuide } from "@tollbooth-dpyc/web/agent-guide";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string };

function resolveCommit(): string {
  if (process.env.CF_PAGES_COMMIT_SHA) return process.env.CF_PAGES_COMMIT_SHA.slice(0, 7);
  if (process.env.COMMIT_SHA) return process.env.COMMIT_SHA.slice(0, 7);
  try {
    return execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return "dev";
  }
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // What the PDF reader asks for by name: scan decoders, standard fonts and character maps.
    viteStaticCopy({
      targets: ["wasm", "standard_fonts", "cmaps"].map((folder) => ({ src: `node_modules/pdfjs-dist/${folder}/*`, dest: `pdf/${folder}`, rename: { stripBase: true } })),
    }),
    agentGuide({
      name: "FolioSteward",
      summary:
        "Sovereign estate operations for a principal and steward: physical assets, public parcel records, trusted advisors, family authority, and bring-your-own-AI playbooks.",
      site: "https://foliosteward.tollbooth-dpyc.com",
      mcpUrl: "https://foliosteward-mcp.fastmcp.app/mcp",
      toolPrefix: "foliosteward",
      source: "https://github.com/lonniev/foliosteward-mcp",
      registryName: "com.tollbooth-dpyc/foliosteward-mcp",
      body: "agent-guide.md",
    }),
  ],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_COMMIT__: JSON.stringify(resolveCommit()),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
  build: { outDir: "dist" },
  server: {
    proxy: {
      "/mcp": {
        target: "https://foliosteward.tollbooth-dpyc.com",
        changeOrigin: true,
      },
    },
  },
});
