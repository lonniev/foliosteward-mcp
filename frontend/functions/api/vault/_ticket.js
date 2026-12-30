const METHODS = new Set(["PUT", "GET", "DELETE"]);

export function canonicalTicket(method, officeId, docId, r2Key, exp) {
  return ["v1", method, officeId, docId, r2Key, String(exp)].join("\n");
}

function hex(buffer) {
  return [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function timingSafeEqual(left, right) {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return diff === 0;
}

export async function hmacHex(secret, payload) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signed = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return hex(signed);
}

export async function verifyTicket({
  secret,
  method,
  officeId,
  docId,
  r2Key,
  exp,
  signature,
  now = Math.floor(Date.now() / 1000),
}) {
  if (!secret) return { ok: false, status: 503, message: "File storage is not ready yet." };
  const verb = String(method || "").trim().toUpperCase();
  if (!METHODS.has(verb)) return { ok: false, status: 400, message: "That ticket method is not allowed." };
  const expiry = Number(exp);
  if (!Number.isInteger(expiry)) return { ok: false, status: 400, message: "That ticket is not valid." };
  if (expiry < now) return { ok: false, status: 401, message: "That ticket has expired." };
  const expected = await hmacHex(secret, canonicalTicket(verb, officeId, docId, r2Key, expiry));
  const given = String(signature || "").trim().toLowerCase();
  if (!given || !timingSafeEqual(expected, given)) {
    return { ok: false, status: 401, message: "That ticket is not valid." };
  }
  return { ok: true, method: verb, exp: expiry };
}

export function parseVaultPath(pathname) {
  const parts = String(pathname || "")
    .replace(/^\/api\/vault\/?/, "")
    .split("/")
    .filter(Boolean)
    .map((part) => decodeURIComponent(part));
  if (parts.length !== 3) return null;
  const [officeId, docId, filename] = parts;
  if (!officeId || !docId || !filename) return null;
  if ([officeId, docId, filename].some((part) => part.includes("..") || part.includes("\\"))) return null;
  return { officeId, docId, filename, r2Key: `${officeId}/${docId}/${filename}` };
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
