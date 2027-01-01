import type { SavedParcelProperty } from "../data/parcels.ts";
import { folioRecordRef, getByRef, listDocuments, type LiveDocument } from "./mcp.ts";
import { downloadVaultFile } from "./vault.ts";
import { forgetEveryFile } from "./vaultFile.ts";
import { photoFor } from "./trophy.ts";
import { polygonRings } from "./places.ts";

const cache = new Map<string, Promise<string>>();

export function parcelPreviewSrc(row: SavedParcelProperty): string {
  const rings = polygonRings(row.geometry);
  if (!rings.length) return "";
  const pts = rings.flat();
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const pad = 8;
  const width = 320;
  const height = 240;
  const spanX = Math.max(maxX - minX, 1e-9);
  const spanY = Math.max(maxY - minY, 1e-9);
  const path = rings
    .map((ring) =>
      ring
        .map((pt, index) => {
          const x = pad + ((pt[0] - minX) / spanX) * (width - pad * 2);
          const y = pad + ((maxY - pt[1]) / spanY) * (height - pad * 2);
          return `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
        })
        .join(" ") + " Z",
    )
    .join(" ");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#d9cbb3"/><path d="${path}" fill="#4a615055" stroke="#4a6150" stroke-width="2"/></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function fallbackPhoto(row: SavedParcelProperty): string {
  return parcelPreviewSrc(row) || photoFor("property", row.image_ref);
}

const SHELF = "foliosteward-photos";
const shelfKey = (docId: string) => `/vault-photo/${encodeURIComponent(docId)}`;

/** The browser's own store of photos already fetched, where it has one. */
async function photoShelf(): Promise<Cache | null> {
  try {
    return typeof caches === "undefined" ? null : await caches.open(SHELF);
  } catch {
    return null;
  }
}

async function readVaultPhoto(officeId: string, docId: string, subjectRef: string): Promise<string> {
  const shelf = await photoShelf();
  const kept = await shelf?.match(shelfKey(docId)).catch(() => undefined);
  if (kept) return URL.createObjectURL(await kept.blob());
  let doc: LiveDocument | undefined;
  try {
    const answer = await getByRef(`folio://office/${officeId}/document/${docId}`);
    doc = answer.row as LiveDocument | undefined;
  } catch {
    const page = await listDocuments(officeId, { subject_ref: subjectRef });
    doc = page.rows.find((item) => item.id === docId);
  }
  if (!doc) return "";
  if (doc.file_url) return doc.file_url;
  const blob = await downloadVaultFile(doc);
  void shelf?.put(shelfKey(docId), new Response(blob)).catch(() => undefined);
  return URL.createObjectURL(blob);
}

/**
 * A Vault image as something an <img> can show, or nothing when it cannot be read.
 * A photo is fetched once: everything that shows it shares the one read, and the browser keeps it across visits.
 */
export function loadVaultPhoto(officeId: string, docId: string, subjectRef: string): Promise<string> {
  if (!docId) return Promise.resolve("");
  const held = cache.get(docId);
  if (held) return held;
  const reading = readVaultPhoto(officeId, docId, subjectRef).catch(() => "").then((src) => {
    if (!src) cache.delete(docId);
    return src;
  });
  cache.set(docId, reading);
  return reading;
}

export async function loadDisplayPhoto(row: SavedParcelProperty): Promise<string> {
  const src = await loadVaultPhoto(row.officeId, row.display_photo_document_id || "", folioRecordRef(row.officeId, "property", row.id));
  return src || fallbackPhoto(row);
}

export function forgetDisplayPhoto(docId: string) {
  void cache.get(docId)?.then((url) => {
    if (url.startsWith("blob:")) URL.revokeObjectURL(url);
  });
  cache.delete(docId);
  void photoShelf().then((shelf) => shelf?.delete(shelfKey(docId))).catch(() => undefined);
}

/** Sign-out, or another person signing in: no photo or file is kept. */
export function forgetEveryPhoto() {
  forgetEveryFile();
  cache.clear();
  if (typeof caches !== "undefined") void caches.delete(SHELF).catch(() => undefined);
}
