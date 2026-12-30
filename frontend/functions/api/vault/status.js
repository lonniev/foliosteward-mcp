import { plain } from "./_ticket.js";

export async function onRequestGet({ env }) {
  const ready = Boolean(env?.VAULT_BUCKET) && Boolean(env?.VAULT_SIGNING_SECRET);
  return new Response(ready ? "File storage is ready." : "File storage is not ready yet.", {
    status: ready ? 200 : 503,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

export async function onRequest({ request, env }) {
  if (request.method === "GET") return onRequestGet({ env });
  return plain("File storage is not ready yet.", 405);
}
