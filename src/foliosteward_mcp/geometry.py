"""Property boundary geometry as GeoJSON."""

from __future__ import annotations

from typing import Any

from foliosteward_mcp.errors import FolioError


def as_polygon(geometry: Any) -> dict[str, Any] | None:
    if not isinstance(geometry, dict):
        return None
    kind = geometry.get("type")
    coords = geometry.get("coordinates")
    if kind == "Polygon" and isinstance(coords, list) and coords:
        return {"type": "Polygon", "coordinates": coords}
    if kind == "MultiPolygon" and isinstance(coords, list) and coords:
        first = coords[0]
        if isinstance(first, list) and first:
            return {"type": "Polygon", "coordinates": first}
    return None


def require_polygon(geometry: Any) -> dict[str, Any]:
    polygon = as_polygon(geometry)
    if polygon is None:
        raise FolioError("This parcel has no usable boundary geometry.")
    return polygon


def require_boundary(geometry: Any) -> dict[str, Any]:
    if isinstance(geometry, dict) and geometry.get("type") == "Point":
        coords = geometry.get("coordinates")
        if isinstance(coords, list) and len(coords) >= 2:
            return {"type": "Point", "coordinates": [float(coords[0]), float(coords[1])]}
    return require_polygon(geometry)


def centre_of(geometry: Any) -> tuple[float, float] | None:
    """(lat, lon) of a Point, or the average of a polygon's outer ring."""
    if isinstance(geometry, dict) and geometry.get("type") == "Point":
        lon, lat = geometry["coordinates"][:2]
        return float(lat), float(lon)
    polygon = as_polygon(geometry)
    ring = [pt for pt in (polygon["coordinates"][0] if polygon else []) if isinstance(pt, list) and len(pt) >= 2]
    if ring[1:] and ring[0] == ring[-1]:
        ring = ring[:-1]
    if not ring:
        return None
    return sum(float(pt[1]) for pt in ring) / len(ring), sum(float(pt[0]) for pt in ring) / len(ring)
