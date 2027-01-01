import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { IMAGERY, IMAGERY_ATTRIBUTION, polygonRings, type PolygonGeom } from "../lib/places.ts";

/** A small still aerial map: the located pin, and the parcel outline when there is one. */
export function LocationMap({
  lat,
  lon,
  outline,
  label,
}: {
  lat: number;
  lon: number;
  outline: PolygonGeom | null;
  label: string;
}) {
  const host = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!host.current) return undefined;
    const map = L.map(host.current, {
      zoomControl: false,
      dragging: false,
      scrollWheelZoom: false,
      doubleClickZoom: false,
      boxZoom: false,
      keyboard: false,
      touchZoom: false,
    });
    L.tileLayer(IMAGERY, { attribution: IMAGERY_ATTRIBUTION, maxZoom: 19 }).addTo(map);
    const rings = polygonRings(outline).map((ring) => ring.map(([x, y]) => [y, x] as [number, number]));
    const aim = () => {
      map.invalidateSize({ animate: false });
      // The whole parcel when its outline is known, with the pin always in view.
      if (rings.length) map.fitBounds(L.latLngBounds([...rings.flat(), [lat, lon]]), { padding: [18, 18], maxZoom: 18, animate: false });
      else map.setView([lat, lon], 17, { animate: false });
    };
    aim();
    for (const ring of rings) {
      L.polygon(ring, { color: "#e9d8a6", weight: 2, fillOpacity: 0.08 }).addTo(map);
    }
    L.circleMarker([lat, lon], { radius: 7, color: "#fff", weight: 2, fillColor: "#b5562b", fillOpacity: 1 }).addTo(map);
    // A dialog that grows leaves the map with gray, unfilled ground unless it is told.
    const watch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(aim);
    watch?.observe(host.current);
    return () => {
      watch?.disconnect();
      map.remove();
    };
  }, [lat, lon, outline]);

  return <div ref={host} className="location-map" role="img" aria-label={label} />;
}
