import { resolveOperatorIdentity } from "./_operator.js";
import { plain } from "./_ticket.js";

export async function onRequestGet({ env }) {
  let ready = Boolean(env?.VAULT_BUCKET);
  if (ready) {
    try {
      const operator = await resolveOperatorIdentity(env);
      ready = Boolean(operator?.operator_pubkey);
    } catch {
      ready = false;
    }
  }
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
