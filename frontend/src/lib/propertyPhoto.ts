import type { SavedParcelProperty } from "../data/parcels.ts";
import { folioRecordRef, getByRef, listDocuments, type LiveDocument } from "./mcp.ts";
import { downloadVaultFile } from "./vault.ts";
import { photoFor } from "./trophy.ts";
import { polygonRings } from "./places.ts";

const cache = new Map<string, string>();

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

export async function loadDisplayPhoto(row: SavedParcelProperty): Promise<string> {
  const docId = row.display_photo_document_id || "";
  if (!docId) return fallbackPhoto(row);
  const cached = cache.get(docId);
  if (cached) return cached;
  try {
    const ref = folioRecordRef(row.officeId, "property", row.id).replace(/\/property\/.+$/, `/document/${docId}`);
    let doc: LiveDocument | undefined;
    try {
      const answer = await getByRef(`folio://office/${row.officeId}/document/${docId}`);
      doc = answer.row as LiveDocument | undefined;
    } catch {
      const page = await listDocuments(row.officeId, { subject_ref: folioRecordRef(row.officeId, "property", row.id) });
      doc = page.rows.find((item) => item.id === docId);
    }
    void ref;
    if (!doc) return fallbackPhoto(row);
    if (doc.file_url) {
      cache.set(docId, doc.file_url);
      return doc.file_url;
    }
    const blob = await downloadVaultFile(doc);
    const url = URL.createObjectURL(blob);
    cache.set(docId, url);
    return url;
  } catch {
    return fallbackPhoto(row);
  }
}

export function forgetDisplayPhoto(docId: string) {
  const url = cache.get(docId);
  if (url?.startsWith("blob:")) URL.revokeObjectURL(url);
  cache.delete(docId);
}
