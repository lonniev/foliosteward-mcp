interface PolygonGeom {
  type?: string;
  coordinates?: number[][][];
}

function ringsOf(geometry: PolygonGeom | null | undefined): number[][][] {
  if (!geometry || geometry.type !== "Polygon" || !Array.isArray(geometry.coordinates)) return [];
  return geometry.coordinates.filter((ring) => Array.isArray(ring) && ring.length >= 4);
}

export function ParcelOutline({
  geometry,
  label = "Parcel outline",
}: {
  geometry: PolygonGeom | null | undefined;
  label?: string;
}) {
  const rings = ringsOf(geometry);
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
  return (
    <svg className="parcel-outline" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
      <path d={path} />
    </svg>
  );
}
