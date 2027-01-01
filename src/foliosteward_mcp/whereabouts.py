"""Say where a position is the way a person would: at the lodge, or in Lyon."""

from __future__ import annotations

import math
from typing import Any

from foliosteward_mcp.geometry import as_polygon, centre_of

_KM_PER_DEGREE = 111.2
_BESIDE_A_PROPERTY_KM = 0.15
_MOST_DOUBT_KM = 0.35


def _km(lat: float, lon: float, to_lat: float, to_lon: float) -> float:
    across = (to_lon - lon + 180) % 360 - 180
    return math.hypot(to_lat - lat, across * math.cos(math.radians(lat))) * _KM_PER_DEGREE


def _inside(lat: float, lon: float, geometry: Any) -> bool:
    polygon = as_polygon(geometry)
    if polygon is None:
        return False
    ring, inside = polygon["coordinates"][0], False
    for (x1, y1, *_), (x2, y2, *_) in zip(ring, ring[1:] + ring[:1], strict=True):
        if (y1 > lat) != (y2 > lat) and lon < (x2 - x1) * (lat - y1) / (y2 - y1) + x1:
            inside = not inside
    return inside


def _at_property(lat: float, lon: float, accuracy_m: float, properties: list[dict[str, Any]]) -> str:
    """The property they are on, or the closest one they are beside, allowing for a loose fix."""
    reach = _BESIDE_A_PROPERTY_KM + min(accuracy_m / 1000, _MOST_DOUBT_KM)
    found: list[tuple[bool, float, str]] = []
    for row in properties:
        spot = row.get("location") if isinstance(row.get("location"), dict) else {}
        centre = (spot["lat"], spot["lon"]) if spot and spot.get("lat") is not None and spot.get("lon") is not None else centre_of(row.get("geometry"))
        away = _km(lat, lon, float(centre[0]), float(centre[1])) if centre else math.inf
        on_it = _inside(lat, lon, row.get("geometry"))
        if row.get("name") and (on_it or away <= reach):
            found.append((not on_it, away, str(row["name"])))
    return min(found)[2] if found else ""


def describe(location: dict[str, Any], properties: list[dict[str, Any]]) -> str:
    """The property they are at, else the town they shared, else nothing."""
    name = _at_property(float(location["lat"]), float(location["lon"]), float(location.get("accuracy_m") or 0), properties)
    town = str(location.get("town") or "")
    return f"At {name}" if name else f"In {town}" if town else ""
