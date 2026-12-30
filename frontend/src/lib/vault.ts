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

export function isoLocalDate(value = new Date()): string {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function vaultDateRange(
  preset: VaultDatePreset,
  from = "",
  to = "",
  today = new Date(),
): { date_from?: string; date_to?: string } {
  if (preset === "any") return {};
  if (preset === "custom") {
    return {
      ...(from ? { date_from: from } : {}),
      ...(to ? { date_to: to } : {}),
    };
  }
  const end = isoLocalDate(today);
  if (preset === "year") return { date_from: `${today.getFullYear()}-01-01`, date_to: end };
  const start = new Date(today);
  start.setDate(start.getDate() - (preset === "30" ? 30 : 90));
  return { date_from: isoLocalDate(start), date_to: end };
}

export function folderForRecord(kind: string, name: string, year = new Date().getFullYear()): string {
  const label = (name || "Record").replaceAll("/", "-").trim() || "Record";
  if (kind === "property") return `/Properties/${label}`;
  if (kind === "asset") return `/Assets/${label}`;
  if (kind === "person" || kind === "vendor" || kind === "staff") return `/Vendors/${label}`;
  if (kind === "work_order") return `/Work orders/${label}`;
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
