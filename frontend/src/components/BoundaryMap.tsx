import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

export type DrawMode = "pin" | "draw";

export interface BoundaryValue {
  mode: DrawMode;
  pin: [number, number] | null;
  ring: [number, number][];
}

const IMAGERY = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";

export function boundaryGeometry(value: BoundaryValue): { type: string; coordinates: unknown } | null {
  if (value.mode === "pin" && value.pin) {
    return { type: "Point", coordinates: value.pin };
  }
  if (value.mode === "draw" && value.ring.length >= 3) {
    const ring = value.ring.map(([lon, lat]) => [lon, lat]);
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) ring.push(first);
    return { type: "Polygon", coordinates: [ring] };
  }
  return null;
}

export function BoundaryMap({
  value,
  onChange,
  centre,
}: {
  value: BoundaryValue;
  onChange: (next: BoundaryValue) => void;
  centre?: [number, number] | null;
}) {
  const host = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const valueRef = useRef(value);
  const changeRef = useRef(onChange);
  valueRef.current = value;
  changeRef.current = onChange;

  useEffect(() => {
    if (!host.current || mapRef.current) return;
    const start = centre ?? [-73.1, 44.0];
    const map = L.map(host.current, { scrollWheelZoom: false }).setView([start[1], start[0]], centre ? 16 : 7);
    L.tileLayer(IMAGERY, {
      attribution: "Imagery © Esri",
      maxZoom: 19,
    }).addTo(map);
    layer.current = L.layerGroup().addTo(map);
    map.on("click", (event: L.LeafletMouseEvent) => {
      const point: [number, number] = [event.latlng.lng, event.latlng.lat];
      const current = valueRef.current;
      if (current.mode === "pin") changeRef.current({ ...current, pin: point });
      else changeRef.current({ ...current, ring: [...current.ring, point] });
    });
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [centre]);

  useEffect(() => {
    const map = mapRef.current;
    const group = layer.current;
    if (!map || !group) return;
    group.clearLayers();
    if (value.pin) L.circleMarker([value.pin[1], value.pin[0]], { radius: 8, color: "#a67c3e" }).addTo(group);
    if (value.ring.length) {
      L.polygon(value.ring.map(([lon, lat]) => [lat, lon]), { color: "#4a6150" }).addTo(group);
    }
    if (centre) map.setView([centre[1], centre[0]], 16);
  }, [value, centre]);

  return <div ref={host} className="boundary-map" role="application" aria-label="Property map" />;
}
