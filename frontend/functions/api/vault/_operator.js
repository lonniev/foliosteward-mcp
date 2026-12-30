import { decode, npubEncode } from "nostr-tools/nip19";

const DEFAULT_MCP_ORIGIN = "https://foliosteward-mcp.fastmcp.app";
const CACHE_MS = 5 * 60 * 1000;
const HEX64 = /^[0-9a-f]{64}$/;

let cached = { identity: null, until: 0, source: "" };

export function resetOperatorCache() {
  cached = { identity: null, until: 0, source: "" };
}

function hexFromNpub(npub) {
  const decoded = decode(String(npub || "").trim());
  if (decoded.type !== "npub" || typeof decoded.data !== "string") {
    throw new Error("operator npub is not valid");
  }
  const hex = decoded.data.toLowerCase();
  if (!HEX64.test(hex)) throw new Error("operator npub is not valid");
  if (npubEncode(hex) !== String(npub).trim()) throw new Error("operator npub is not valid");
  return hex;
}

export function parseOperatorIdentity(value, pubkey = "") {
  const text = String(value || "").trim();
  const givenHex = String(pubkey || "").trim().toLowerCase();
  let hex = "";
  let npub = "";
  if (text.startsWith("npub1")) {
    hex = hexFromNpub(text);
    npub = text;
  } else if (HEX64.test(text.toLowerCase())) {
    hex = text.toLowerCase();
    npub = npubEncode(hex);
  } else {
    throw new Error("operator identity is not valid");
  }
  if (givenHex) {
    if (!HEX64.test(givenHex) || givenHex !== hex) {
      throw new Error("operator identity is not valid");
    }
  }
  return { operator_npub: npub, operator_pubkey: hex };
}

function trustedOrigin(env) {
  const raw = String(env?.MCP_ORIGIN || DEFAULT_MCP_ORIGIN).trim().replace(/\/$/, "");
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("operator discovery origin is not valid");
  }
  if (url.protocol !== "https:") throw new Error("operator discovery origin is not valid");
  return url.origin;
}

async function fetchDiscovery(origin) {
  const paths = ["/.well-known/foliosteward.json", "/health"];
  let lastError = null;
  for (const path of paths) {
    try {
      const response = await fetch(`${origin}${path}`, {
        headers: { accept: "application/json" },
      });
      if (!response.ok) continue;
      const data = await response.json();
      if (!data || typeof data !== "object") continue;
      return parseOperatorIdentity(data.operator_npub || data.operator_pubkey, data.operator_pubkey || "");
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error("operator identity is not available");
}

export async function resolveOperatorIdentity(env = {}, { now = Date.now(), fetchImpl } = {}) {
  const override = String(env?.OPERATOR_NPUB || env?.OPERATOR_PUBKEY || "").trim();
  if (override) {
    const pinned = parseOperatorIdentity(override, env?.OPERATOR_PUBKEY || "");
    cached = { identity: pinned, until: now + CACHE_MS, source: "env" };
    return pinned;
  }
  if (cached.identity && cached.until > now && cached.source === "discovery") {
    return cached.identity;
  }
  const origin = trustedOrigin(env);
  const previousFetch = globalThis.fetch;
  if (fetchImpl) globalThis.fetch = fetchImpl;
  try {
    const discovered = await fetchDiscovery(origin);
    cached = { identity: discovered, until: now + CACHE_MS, source: "discovery" };
    return discovered;
  } finally {
    if (fetchImpl) globalThis.fetch = previousFetch;
  }
}
