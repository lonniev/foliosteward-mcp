"""US Census geocoder for an address. This path does not call GoodEarth."""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from typing import Any

import httpx

from foliosteward_mcp.errors import FolioError

CENSUS_ONELINE = "https://geocoding.geo.census.gov/geocoder/geographies/onelineaddress"
BENCHMARK = "Public_AR_Current"
VINTAGE = "Current_Current"
USER_AGENT = "FolioSteward/0.1 (address locate)"

GetJson = Callable[[str, dict[str, Any] | None], Awaitable[Any]]
_override: GetJson | None = None


def configure_get_json(fn: GetJson | None) -> None:
    global _override
    _override = fn


async def _get_json(url: str, params: dict[str, Any] | None = None) -> Any:
    if _override is not None:
        return await _override(url, params)
    try:
        async with httpx.AsyncClient(timeout=30.0, headers={"User-Agent": USER_AGENT}) as client:
            response = await client.get(url, params=params)
    except httpx.HTTPError:
        raise FolioError("The address service could not be reached. Try again shortly.") from None
    if response.status_code >= 400:
        raise FolioError("The address service could not answer just now. Try again shortly.")
    try:
        return response.json()
    except ValueError:
        raise FolioError("The address service could not answer just now. Try again shortly.") from None


def _geo(match: dict[str, Any]) -> dict[str, Any]:
    geos = match.get("geographies") or {}
    states = geos.get("States") or []
    counties = geos.get("Counties") or []
    state = states[0] if states else {}
    county = counties[0] if counties else {}
    return {
        "state": str(state.get("STUSAB") or ""),
        "county": str(county.get("NAME") or ""),
    }


async def locate_address(address: str) -> dict[str, Any]:
    text = str(address or "").strip()
    if not text:
        raise FolioError("An address is required.")
    payload = await _get_json(CENSUS_ONELINE, {
        "address": text,
        "benchmark": BENCHMARK,
        "vintage": VINTAGE,
        "format": "json",
    })
    matches = ((payload or {}).get("result") or {}).get("addressMatches") or []
    if not matches:
        return {"success": True, "status": "not_found", "message": "No address matched.", "match": None}
    match = matches[0]
    coords = match.get("coordinates") or {}
    try:
        lon = float(coords["x"])
        lat = float(coords["y"])
    except (KeyError, TypeError, ValueError):
        return {"success": True, "status": "not_found", "message": "No address matched.", "match": None}
    return {
        "success": True,
        "status": "ok",
        "message": "One address matches.",
        "match": {
            "matched_address": str(match.get("matchedAddress") or text),
            "lon": lon,
            "lat": lat,
            **_geo(match),
            "source_name": "US Census Geocoder",
        },
    }
