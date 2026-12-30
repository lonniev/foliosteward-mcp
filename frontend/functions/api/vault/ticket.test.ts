import { finalizeEvent, generateSecretKey, getPublicKey } from "nostr-tools/pure";
import { npubEncode } from "nostr-tools/nip19";
import { afterEach, describe, expect, it, vi } from "vitest";
import { onRequest } from "./[[path]].js";
import { parseOperatorIdentity, resetOperatorCache, resolveOperatorIdentity } from "./_operator.js";
import { parseVaultPath, verifyTicket } from "./_ticket.js";
import pythonTicket from "./python-ticket.fixture.json";
import { onRequestGet as vaultStatus } from "./status.js";

const TICKET_KIND = 24242;

function encodeTicket(event: Record<string, unknown>): string {
  const json = JSON.stringify(event);
  return btoa(json).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function mintTicket(secret: Uint8Array, claims: {
  method: string;
  officeId: string;
  docId: string;
  patronNpub: string;
  r2Key: string;
  exp: number;
  createdAt?: number;
}) {
  const createdAt = claims.createdAt ?? Math.floor(Date.now() / 1000);
  const event = finalizeEvent({
    kind: TICKET_KIND,
    created_at: createdAt,
    content: "",
    tags: [
      ["office_id", claims.officeId],
      ["doc_id", claims.docId],
      ["patron_npub", claims.patronNpub],
      ["r2_key", claims.r2Key],
      ["method", claims.method],
      ["exp", String(claims.exp)],
      ["created_at", String(createdAt)],
    ],
  }, secret);
  return { event, ticket: encodeTicket(event), createdAt };
}

afterEach(() => {
  resetOperatorCache();
  vi.unstubAllGlobals();
});

describe("schnorr vault tickets", () => {
  it("verifies a ticket minted by the Python Horizon helper", async () => {
    await expect(verifyTicket({
      ticket: pythonTicket.ticket,
      method: pythonTicket.method,
      officeId: pythonTicket.office_id,
      docId: pythonTicket.doc_id,
      patronNpub: pythonTicket.patron_npub,
      r2Key: pythonTicket.r2_key,
      operatorPubkey: pythonTicket.operator_pubkey,
      now: pythonTicket.event.created_at,
    })).resolves.toMatchObject({ ok: true });
    await expect(verifyTicket({
      ticket: pythonTicket.ticket,
      method: "GET",
      officeId: pythonTicket.office_id,
      docId: pythonTicket.doc_id,
      patronNpub: pythonTicket.patron_npub,
      r2Key: pythonTicket.r2_key,
      operatorPubkey: pythonTicket.operator_pubkey,
      now: pythonTicket.event.created_at,
    })).resolves.toMatchObject({ ok: false });
  });

  it("mints with a real secp256k1 key and verifies the Operator signature", async () => {
    const operator = generateSecretKey();
    const patronSecret = generateSecretKey();
    const patronNpub = npubEncode(getPublicKey(patronSecret));
    const officeId = "off-1";
    const docId = "doc-1";
    const r2Key = `${patronNpub}/${officeId}/${docId}/deed.pdf`;
    const exp = Math.floor(Date.now() / 1000) + 120;
    const minted = mintTicket(operator, { method: "PUT", officeId, docId, patronNpub, r2Key, exp });
    await expect(verifyTicket({
      ticket: minted.ticket,
      method: "PUT",
      officeId,
      docId,
      patronNpub,
      r2Key,
      operatorPubkey: getPublicKey(operator),
    })).resolves.toMatchObject({ ok: true });
  });

  it("rejects a tampered payload, wrong pubkey, wrong method, expiry, and prefix", async () => {
    const operator = generateSecretKey();
    const other = generateSecretKey();
    const patronNpub = npubEncode(getPublicKey(generateSecretKey()));
    const officeId = "off-1";
    const docId = "doc-1";
    const r2Key = `${patronNpub}/${officeId}/${docId}/deed.pdf`;
    const exp = Math.floor(Date.now() / 1000) + 120;
    const minted = mintTicket(operator, { method: "PUT", officeId, docId, patronNpub, r2Key, exp });
    const tampered = { ...minted.event, tags: minted.event.tags.map((tag) => [...tag]) };
    const r2Tag = tampered.tags.find((tag) => tag[0] === "r2_key");
    if (r2Tag) r2Tag[1] = `${patronNpub}/${officeId}/${docId}/other.pdf`;
    await expect(verifyTicket({
      ticket: tampered, method: "PUT", officeId, docId, patronNpub, r2Key, operatorPubkey: getPublicKey(operator),
    })).resolves.toMatchObject({ ok: false });
    await expect(verifyTicket({
      ticket: minted.ticket, method: "PUT", officeId, docId, patronNpub, r2Key, operatorPubkey: getPublicKey(other),
    })).resolves.toMatchObject({ ok: false, status: 401 });
    await expect(verifyTicket({
      ticket: minted.ticket, method: "GET", officeId, docId, patronNpub, r2Key, operatorPubkey: getPublicKey(operator),
    })).resolves.toMatchObject({ ok: false });
    await expect(verifyTicket({
      ticket: minted.ticket, method: "PUT", officeId, docId, patronNpub, r2Key, operatorPubkey: getPublicKey(operator), now: exp + 5,
    })).resolves.toMatchObject({ ok: false, status: 401 });
    const wrongPrefix = `${npubEncode(getPublicKey(other))}/${officeId}/${docId}/deed.pdf`;
    await expect(verifyTicket({
      ticket: minted.ticket, method: "PUT", officeId, docId, patronNpub, r2Key: wrongPrefix, operatorPubkey: getPublicKey(operator),
    })).resolves.toMatchObject({ ok: false });
    expect(parseVaultPath(`/api/vault/${patronNpub}/${officeId}/${docId}/deed.pdf`)).toEqual({
      patronNpub, officeId, docId, filename: "deed.pdf", r2Key,
    });
    expect(parseVaultPath(`/api/vault/${patronNpub}/${officeId}/../secret`)).toBeNull();
    expect(parseVaultPath(`/api/vault/${officeId}/${docId}/deed.pdf`)).toBeNull();
    expect(parseVaultPath(`/api/vault/${patronNpub}/${officeId}/${docId}/../deed.pdf`)).toBeNull();
  });

  it("pins OPERATOR_NPUB and refuses a forged discovery pubkey", async () => {
    const operator = generateSecretKey();
    const forged = generateSecretKey();
    const npub = npubEncode(getPublicKey(operator));
    expect(parseOperatorIdentity(npub, getPublicKey(operator)).operator_pubkey).toBe(getPublicKey(operator));
    expect(() => parseOperatorIdentity(npub, getPublicKey(forged))).toThrow(/not valid/);
    const discovered = await resolveOperatorIdentity({ OPERATOR_NPUB: npub });
    expect(discovered.operator_npub).toBe(npub);
    resetOperatorCache();
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({
      operator_npub: npubEncode(getPublicKey(forged)),
      operator_pubkey: getPublicKey(operator),
    }), { status: 200, headers: { "content-type": "application/json" } }));
    await expect(resolveOperatorIdentity({ MCP_ORIGIN: "https://foliosteward-mcp.fastmcp.app" }, { fetchImpl })).rejects.toThrow();
  });

  it("reports File storage is ready when the bucket is bound and the Operator pubkey is available", async () => {
    const operator = generateSecretKey();
    const response = await vaultStatus({
      env: { VAULT_BUCKET: {}, OPERATOR_NPUB: npubEncode(getPublicKey(operator)) },
    });
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("File storage is ready.");
    const missing = await vaultStatus({ env: {} });
    expect(missing.status).toBe(503);
  });

  it("lets a verified PUT reach the bucket and rejects a ticket for another patron prefix", async () => {
    const operator = generateSecretKey();
    const patronNpub = npubEncode(getPublicKey(generateSecretKey()));
    const otherNpub = npubEncode(getPublicKey(generateSecretKey()));
    const officeId = "off-1";
    const docId = "doc-1";
    const r2Key = `${patronNpub}/${officeId}/${docId}/deed.pdf`;
    const exp = Math.floor(Date.now() / 1000) + 120;
    const minted = mintTicket(operator, { method: "PUT", officeId, docId, patronNpub, r2Key, exp });
    const puts: string[] = [];
    const env = {
      VAULT_BUCKET: {
        put: async (key: string) => {
          puts.push(key);
        },
      },
      OPERATOR_NPUB: npubEncode(getPublicKey(operator)),
    };
    const saved = await onRequest({
      request: new Request(`https://foliosteward.example/api/vault/${patronNpub}/${officeId}/${docId}/deed.pdf?ticket=${minted.ticket}&method=PUT`, {
        method: "PUT",
        body: "deed",
      }),
      env,
    });
    expect(saved.status).toBe(200);
    expect(puts).toEqual([r2Key]);
    const stolen = mintTicket(operator, {
      method: "PUT", officeId, docId, patronNpub: otherNpub, r2Key: `${otherNpub}/${officeId}/${docId}/deed.pdf`, exp,
    });
    const refused = await onRequest({
      request: new Request(`https://foliosteward.example/api/vault/${patronNpub}/${officeId}/${docId}/deed.pdf?ticket=${stolen.ticket}&method=PUT`, {
        method: "PUT",
        body: "deed",
      }),
      env,
    });
    expect(refused.status).toBe(401);
    expect(puts).toEqual([r2Key]);
  });
});
