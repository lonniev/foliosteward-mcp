import { defaultSigner } from "@tollbooth-dpyc/web";
import type { LiveDocument } from "./mcp.ts";

export const DOCUMENT_ATTESTATION_KIND = 24243;

export function attestationTemplate(doc: Pick<LiveDocument, "id" | "office_id" | "filename" | "sha256">) {
  const sha256 = (doc.sha256 || "").trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(sha256)) {
    throw new Error("This file needs a fingerprint before it can be signed.");
  }
  return {
    kind: DOCUMENT_ATTESTATION_KIND,
    created_at: Math.floor(Date.now() / 1000),
    content: "",
    tags: [
      ["x", sha256],
      ["office_id", doc.office_id],
      ["doc_id", doc.id],
      ["filename", doc.filename],
    ],
  };
}

export async function signDocumentAttestation(doc: Pick<LiveDocument, "id" | "office_id" | "filename" | "sha256">) {
  const signer = defaultSigner();
  if (!signer) {
    throw new Error("Sign in with a key that can sign this document.");
  }
  return signer.signEvent(attestationTemplate(doc));
}

export function truncateNpub(npub: string): string {
  const text = (npub || "").trim();
  if (text.length <= 16) return text;
  return `${text.slice(0, 10)}…${text.slice(-4)}`;
}

export function audienceLabel(doc: LiveDocument): string {
  if ((doc.visibility || "office") !== "selected") return "";
  const count = doc.allowed_npubs?.length ?? 0;
  return count === 1 ? "Restricted · 1 person" : `Restricted · ${count} people`;
}

export function signatureBadge(doc: LiveDocument): { label: string; tone: "ok" | "warn" | "muted" } {
  const status = doc.signature_status;
  const verified = status?.verified_count ?? doc.verified_count ?? 0;
  if (status?.mismatched || (doc.signatures ?? []).some((item) => item.stale && !item.matches_current_sha256)) {
    if (verified === 0) return { label: "File changed since signed", tone: "warn" };
  }
  if (verified > 0) {
    return { label: `Signed · ${verified} verified`, tone: "ok" };
  }
  return { label: "Unsigned", tone: "muted" };
}
