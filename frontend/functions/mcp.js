// Cloudflare Pages Function: /mcp → the FolioSteward operator on Horizon.
import { makeMcpProxy } from "@tollbooth-dpyc/web/pages-proxy";

export const onRequest = makeMcpProxy("https://foliosteward-mcp.fastmcp.app/mcp");
