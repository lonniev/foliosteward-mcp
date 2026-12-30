import { resolveOperatorIdentity } from "./_operator.js";
import { parseVaultPath, plain, verifyTicket } from "./_ticket.js";

const MAX_BYTES = 25 * 1024 * 1024;

function ticketFrom(request) {
  const url = new URL(request.url);
  const header = request.headers.get("authorization") || "";
  const bearer = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  return {
    ticket: url.searchParams.get("ticket") || bearer,
    method: (url.searchParams.get("method") || request.method || "").toUpperCase(),
  };
}

export async function onRequest({ request, env }) {
  if (!env?.VAULT_BUCKET) {
    return plain("File storage is not ready yet.", 503);
  }
  let operator;
  try {
    operator = await resolveOperatorIdentity(env);
  } catch {
    return plain("File storage is not ready yet.", 503);
  }
  const parsed = parseVaultPath(new URL(request.url).pathname);
  if (!parsed) return plain("That file path is not valid.", 400);
  const ticket = ticketFrom(request);
  if (ticket.method !== request.method.toUpperCase()) {
    return plain("That ticket is not valid for this request.", 401);
  }
  const checked = await verifyTicket({
    ticket: ticket.ticket,
    method: request.method,
    officeId: parsed.officeId,
    docId: parsed.docId,
    patronNpub: parsed.patronNpub,
    r2Key: parsed.r2Key,
    operatorPubkey: operator.operator_pubkey,
  });
  if (!checked.ok) return plain(checked.message, checked.status);
  if (!parsed.r2Key.startsWith(`${parsed.patronNpub}/${parsed.officeId}/`)) {
    return plain("That file path is not valid.", 400);
  }

  if (request.method === "PUT") {
    const length = Number(request.headers.get("content-length") || "0");
    if (length > MAX_BYTES) return plain("That file is too large.", 413);
    const body = await request.arrayBuffer();
    if (body.byteLength > MAX_BYTES) return plain("That file is too large.", 413);
    await env.VAULT_BUCKET.put(parsed.r2Key, body, {
      httpMetadata: { contentType: request.headers.get("content-type") || "application/octet-stream" },
    });
    return plain("Saved.", 200);
  }

  if (request.method === "GET") {
    const object = await env.VAULT_BUCKET.get(parsed.r2Key);
    if (!object) return plain("That file is not in the vault.", 404);
    const headers = new Headers();
    object.writeHttpMetadata(headers);
    headers.set("cache-control", "private, no-store");
    headers.set("x-content-type-options", "nosniff");
    headers.set("content-disposition", `inline; filename="${parsed.filename.replaceAll('"', "")}"`);
    return new Response(object.body, { status: 200, headers });
  }

  if (request.method === "DELETE") {
    await env.VAULT_BUCKET.delete(parsed.r2Key);
    return plain("Deleted.", 200);
  }

  return plain("That ticket method is not allowed.", 405);
}
