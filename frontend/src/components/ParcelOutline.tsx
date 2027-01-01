import { polygonRings, type PolygonGeom } from "../lib/places.ts";

export function ParcelOutline({
  geometry,
  label = "Parcel outline",
}: {
  geometry: PolygonGeom | null | undefined;
  label?: string;
}) {
  const rings = polygonRings(geometry);
  if (!rings.length) {
    return <p className="muted">No parcel outline on this property yet.</p>;
  }
  const pts = rings.flat();
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const pad = 8;
  const width = 280;
  const height = 160;
  // A degree east is shorter than a degree north away from the equator. One scale for both keeps the true shape.
  const squeeze = Math.cos((((minY + maxY) / 2) * Math.PI) / 180);
  const spanX = Math.max((maxX - minX) * squeeze, 1e-9);
  const spanY = Math.max(maxY - minY, 1e-9);
  const scale = Math.min((width - pad * 2) / spanX, (height - pad * 2) / spanY);
  const left = (width - spanX * scale) / 2;
  const top = (height - spanY * scale) / 2;
  const path = rings
    .map((ring) =>
      ring
        .map((pt, index) => {
          const x = left + (pt[0] - minX) * squeeze * scale;
          const y = top + (maxY - pt[1]) * scale;
          return `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
        })
        .join(" ") + " Z",
    )
    .join(" ");
  return (
    <svg className="parcel-outline" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
      <path d={path} />
    </svg>
  );
}
