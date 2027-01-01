import type { LiveDocument } from "./mcp.ts";
import { downloadVaultFile } from "./vault.ts";

/** Files read this visit. Held in memory only, so a deed is never left on a shared machine. */
const held = new Map<string, Promise<Blob>>();
const HELD_MOST = 30;

/** A new fingerprint is a new file, so a replaced file is read again. */
export function fileKey(doc: LiveDocument): string {
  return `${doc.id}:${doc.sha256 || doc.updated_at || ""}`;
}

/** One file's bytes. Each opening is paid for, so a file already read is not fetched twice. */
export function readVaultFile(doc: LiveDocument): Promise<Blob> {
  const key = fileKey(doc);
  const reading = held.get(key) ?? downloadVaultFile(doc);
  held.delete(key);
  held.set(key, reading);
  reading.catch(() => held.delete(key));
  if (held.size > HELD_MOST) held.delete(held.keys().next().value!);
  return reading;
}

/** Sign-out, or another person signing in: no file is kept. */
export function forgetEveryFile() {
  held.clear();
}

/**
 * The file as something safe to show: a picture or a PDF and nothing else,
 * whatever the stored file claims to be.
 */
export async function readForViewing(doc: LiveDocument): Promise<{ blob: Blob; image: boolean }> {
  const blob = await readVaultFile(doc);
  const mime = (blob.type || doc.mime_type || "").toLowerCase();
  const named = /\.(png|jpe?g|gif|webp)$/i.test(doc.filename || "");
  const image = mime.startsWith("image/") || (named && mime !== "application/pdf");
  return { blob: image ? blob : new Blob([blob], { type: "application/pdf" }), image };
}
