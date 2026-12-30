import { getEventHash, verifyEvent } from "nostr-tools/pure";
import { decode, npubEncode } from "nostr-tools/nip19";

const METHODS = new Set(["PUT", "GET", "DELETE"]);
const TICKET_KIND = 24242;
const TICKET_TAGS = ["office_id", "doc_id", "patron_npub", "r2_key", "method", "exp", "created_at"];
const HEX64 = /^[0-9a-f]{64}$/;
const NPUB = /^npub1[0-9a-z]{20,}$/;

export function decodeTicket(token) {
  const text = String(token || "").trim();
  if (!text) return null;
  if (text.startsWith("{")) {
    try {
      const parsed = JSON.parse(text);
      return parsed && typeof parsed === "object" ? parsed : null;
    } catch {
      return null;
    }
  }
  try {
    const padded = text.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (text.length % 4)) % 4);
    const json = atob(padded);
    const parsed = JSON.parse(json);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function tagValue(event, name) {
  const tags = Array.isArray(event?.tags) ? event.tags : [];
  for (const tag of tags) {
    if (Array.isArray(tag) && tag[0] === name && tag.length > 1) return String(tag[1]);
  }
  return "";
}

function unsignedEvent(event) {
  return {
    pubkey: String(event.pubkey || ""),
    created_at: Number(event.created_at),
    kind: Number(event.kind),
    tags: Array.isArray(event.tags) ? event.tags : [],
    content: String(event.content || ""),
  };
}

export function patronHex(npub) {
  const decoded = decode(String(npub || "").trim());
  if (decoded.type !== "npub" || typeof decoded.data !== "string" || !HEX64.test(decoded.data)) {
    return "";
  }
  if (npubEncode(decoded.data) !== String(npub).trim()) return "";
  return decoded.data;
}

export function r2KeyAllowed(r2Key, patronNpub, officeId, docId) {
  const key = String(r2Key || "");
  if (!key || key.startsWith("/") || key.includes("..") || key.includes("\\") || key.includes("//")) {
    return false;
  }
  const prefix = `${patronNpub}/${officeId}/${docId}/`;
  if (!key.startsWith(prefix)) return false;
  const filename = key.slice(prefix.length);
  return Boolean(filename) && !filename.includes("/");
}

export async function verifyTicket({
  ticket,
  method,
  officeId,
  docId,
  patronNpub,
  r2Key,
  operatorPubkey,
  now = Math.floor(Date.now() / 1000),
}) {
  const trusted = String(operatorPubkey || "").trim().toLowerCase();
  if (!HEX64.test(trusted)) return { ok: false, status: 503, message: "File storage is not ready yet." };
  const verb = String(method || "").trim().toUpperCase();
  if (!METHODS.has(verb)) return { ok: false, status: 400, message: "That ticket method is not allowed." };
  const event = typeof ticket === "string" ? decodeTicket(ticket) : ticket;
  if (!event || typeof event !== "object") return { ok: false, status: 401, message: "That ticket is not valid." };

  const unsigned = unsignedEvent(event);
  let expectedId = "";
  try {
    expectedId = getEventHash(unsigned);
  } catch {
    return { ok: false, status: 401, message: "That ticket is not valid." };
  }
  if (String(event.id || "").toLowerCase() !== expectedId) {
    return { ok: false, status: 401, message: "That ticket is not valid." };
  }
  const fresh = {
    id: expectedId,
    pubkey: unsigned.pubkey,
    created_at: unsigned.created_at,
    kind: unsigned.kind,
    tags: unsigned.tags,
    content: unsigned.content,
    sig: String(event.sig || ""),
  };
  if (!verifyEvent(fresh)) return { ok: false, status: 401, message: "That ticket is not valid." };
  if (String(fresh.pubkey || "").toLowerCase() !== trusted) {
    return { ok: false, status: 401, message: "That ticket is not valid." };
  }
  if (fresh.kind !== TICKET_KIND) return { ok: false, status: 401, message: "That ticket is not valid." };

  const claims = Object.fromEntries(TICKET_TAGS.map((name) => [name, tagValue(fresh, name)]));
  if (TICKET_TAGS.some((name) => !claims[name])) {
    return { ok: false, status: 401, message: "That ticket is not valid." };
  }
  const expiry = Number(claims.exp);
  const created = Number(claims.created_at);
  if (!Number.isInteger(expiry) || !Number.isInteger(created) || created !== fresh.created_at) {
    return { ok: false, status: 400, message: "That ticket is not valid." };
  }
  if (expiry < now) return { ok: false, status: 401, message: "That ticket has expired." };
  if (claims.method !== verb) return { ok: false, status: 401, message: "That ticket is not valid for this request." };
  if (claims.office_id !== officeId || claims.doc_id !== docId || claims.patron_npub !== patronNpub) {
    return { ok: false, status: 401, message: "That ticket is not valid." };
  }
  if (claims.r2_key !== r2Key) return { ok: false, status: 401, message: "That ticket is not valid." };
  if (!r2KeyAllowed(r2Key, patronNpub, officeId, docId)) {
    return { ok: false, status: 400, message: "That file path is not valid." };
  }
  return { ok: true, method: verb, exp: expiry, event: fresh, claims };
}

export function parseVaultPath(pathname) {
  const raw = String(pathname || "");
  if (raw.includes("..") || raw.includes("\\") || raw.includes("//api/vault//")) return null;
  const parts = raw
    .replace(/^\/api\/vault\/?/, "")
    .split("/")
    .filter(Boolean)
    .map((part) => {
      try {
        return decodeURIComponent(part);
      } catch {
        return "";
      }
    });
  if (parts.length !== 4) return null;
  const [patronNpub, officeId, docId, filename] = parts;
  if (!patronNpub || !officeId || !docId || !filename) return null;
  if (!NPUB.test(patronNpub) || !patronHex(patronNpub)) return null;
  if ([patronNpub, officeId, docId, filename].some((part) => part.includes("..") || part.includes("\\") || part.includes("/"))) {
    return null;
  }
  const r2Key = `${patronNpub}/${officeId}/${docId}/${filename}`;
  if (!r2KeyAllowed(r2Key, patronNpub, officeId, docId)) return null;
  return { patronNpub, officeId, docId, filename, r2Key };
}

export function plain(message, status) {
  return new Response(message, {
    status,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
