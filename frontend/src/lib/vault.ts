import { datePresetRange } from "@tollbooth-dpyc/web";
import {
  deleteDocument,
  requestVaultTicket,
  saveDocument,
  type LiveDocument,
  type VaultTicket,
} from "./mcp.ts";

export const VAULT_UNREADY = "File storage is not ready yet. You can still add an external link.";
export const PIN_REMINDER = "Do not store alarm codes or gate PINs in plain files.";

export const DOCUMENT_CATEGORIES = [
  "deed",
  "title",
  "survey",
  "insurance",
  "coi",
  "w9",
  "nda",
  "appraisal",
  "receipt",
  "invoice",
  "warranty",
  "manual",
  "photo",
  "tax",
  "other",
] as const;

export type VaultDatePreset = "any" | "30" | "90" | "year" | "custom";

/** Map the shared preset window onto the vault tool's date_from / date_to. */
export function vaultDateRange(
  preset: VaultDatePreset,
  from = "",
  to = "",
  today = new Date(),
): { date_from?: string; date_to?: string } {
  const range = datePresetRange(preset, from, to, today);
  return {
    ...(range.from ? { date_from: range.from } : {}),
    ...(range.to ? { date_to: range.to } : {}),
  };
}

export function folderForRecord(kind: string, name: string, year = new Date().getFullYear()): string {
  const label = (name || "Record").replaceAll("/", "-").trim() || "Record";
  if (kind === "property") return `/Properties/${label}`;
  if (kind === "asset") return `/Assets/${label}`;
  if (kind === "person" || kind === "vendor" || kind === "staff") return `/Vendors/${label}`;
  if (kind === "task") return `/Tasks/${label}`;
  if (kind === "budget" || kind === "expense") return `/Budgets/${year}`;
  return "/Unfiled";
}

export async function sha256Hex(file: Blob): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function vaultFetch(ticket: VaultTicket, init: RequestInit): Promise<Response> {
  const response = await fetch(ticket.url, init);
  if (!response.ok) {
    const text = (await response.text()).trim();
    throw new Error(text && !text.startsWith("{") ? text : VAULT_UNREADY);
  }
  return response;
}

export async function uploadVaultFile(doc: LiveDocument, file: File): Promise<LiveDocument> {
  const ticket = await requestVaultTicket({
    office_id: doc.office_id,
    doc_id: doc.id,
    method: "PUT",
    r2_key: doc.r2_key,
  });
  await vaultFetch(ticket, {
    method: "PUT",
    headers: { "content-type": file.type || "application/octet-stream" },
    body: file,
  });
  const saved = await saveDocument({
    office_id: doc.office_id,
    doc_id: doc.id,
    filename: doc.filename,
    title: doc.title,
    category: doc.category,
    folder_path: doc.folder_path,
    subject_ref: doc.subject_ref || "",
    mime_type: file.type || "application/octet-stream",
    size_bytes: file.size,
    sha256: doc.sha256 || await sha256Hex(file),
    r2_key: ticket.r2_key,
    expires_at: doc.expires_at || "",
    notes: doc.notes || "",
  });
  return saved.document;
}

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
export const TOO_LARGE = "That file is larger than 25 MB, the most the Vault can hold.";

/** A record that only points at a page elsewhere, with no stored file of its own. */
export function isLinkOnly(doc: LiveDocument): boolean {
  return Boolean(doc.file_url);
}

/** Puts a new file in the place of the one stored. Its title, folder, links and access stay. */
export async function replaceVaultFile(doc: LiveDocument, file: File, expires_at = doc.expires_at || ""): Promise<LiveDocument> {
  if (file.size > MAX_UPLOAD_BYTES) throw new Error(TOO_LARGE);
  const sha256 = await sha256Hex(file);
  if (sha256 === doc.sha256) throw new Error("That is the same file that is already stored.");
  return uploadVaultFile({ ...doc, filename: file.name, sha256, expires_at }, file);
}

export async function downloadVaultFile(doc: LiveDocument): Promise<Blob> {
  if (doc.file_url) {
    const response = await fetch(doc.file_url);
    if (!response.ok) throw new Error("That file could not be opened.");
    return response.blob();
  }
  const ticket = await requestVaultTicket({
    office_id: doc.office_id,
    doc_id: doc.id,
    method: "GET",
    r2_key: doc.r2_key,
  });
  const response = await vaultFetch(ticket, { method: "GET" });
  return response.blob();
}

export async function removeVaultFile(doc: LiveDocument): Promise<void> {
  const deleted = await deleteDocument(doc.id);
  if (deleted.ticket) {
    try {
      await vaultFetch(deleted.ticket, { method: "DELETE" });
    } catch {
      /* metadata is already gone; a leftover object can be cleaned later */
    }
  }
}

export function isPreviewable(doc: LiveDocument): boolean {
  const mime = (doc.mime_type || "").toLowerCase();
  const name = (doc.filename || "").toLowerCase();
  return mime.startsWith("image/") || mime === "application/pdf" || /\.(png|jpe?g|gif|webp|pdf)$/.test(name);
}
