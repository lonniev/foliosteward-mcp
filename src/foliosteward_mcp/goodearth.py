"""FolioSteward as an ordinary client of the GoodEarth MCP.

GoodEarth's published tools are the contract; ``peer`` holds the connection.
"""

from __future__ import annotations

from typing import Any

from foliosteward_mcp.peer import Peer, PeerError

MCP_URL = "https://goodearth-mcp.fastmcp.app/mcp"
CONNECT_FIRST = (
    "Connect GoodEarth first: FolioSteward sends one Nostr message to approve saving a plot."
)


class GoodEarthError(PeerError):
    """GoodEarth could not answer. Never carries a token."""

    default_code = "goodearth_unavailable"


class GoodEarthNotConnected(GoodEarthError):
    """This patron has no working connection to GoodEarth."""


def goodearth_peer(mcp_url: str = MCP_URL) -> Peer:
    return Peer(
        name="GoodEarth",
        mcp_url=mcp_url,
        prefix="goodearth_",
        connect_first=CONNECT_FIRST,
        reason="FolioSteward is asking to look up parcels and save GoodEarth plots for your properties.",
        error=GoodEarthError,
        not_connected=GoodEarthNotConnected,
    )



class MemoryGoodEarth:
    """Test double. Unreachable mode raises the same clean error as live."""

    def __init__(self) -> None:
        self.connected: set[str] = set()
        self.unreachable = False
        self.unfunded = False
        self.plots: list[dict[str, Any]] = []
        self.plot_stations: dict[str, dict[str, str]] = {}
        self.plot_readings: list[dict[str, Any]] = [
            {"sensor_kind": "air_temperature", "quantity": 5.1, "unit": "°C", "observed_at": "2026-12-28T08:00:00Z"},
        ]
        self.calls: list[tuple[str, str, dict[str, Any]]] = []
        self.parcel: dict[str, Any] | None = None
        self.geocode: dict[str, Any] | None = None
        self.terrain: dict[str, Any] | None = None
        self.soil: dict[str, Any] | None = None
        self.climate: dict[str, Any] | None = None

    async def connect(self, npub: str) -> dict[str, Any]:
        if self.unreachable:
            raise GoodEarthError("GoodEarth could not be reached. Try again shortly.")
        return {"phrase": "folio-plot-phrase", "relay": "wss://relay.example"}

    async def finish_connect(self, npub: str, phrase: str) -> None:
        if phrase != "folio-plot-phrase":
            raise GoodEarthError("No reply was found yet.")
        self.connected.add(npub)

    async def is_connected(self, npub: str) -> bool:
        return npub in self.connected

    async def free(self, tool: str, args: dict[str, Any] | None = None) -> dict[str, Any]:
        if self.unreachable:
            raise GoodEarthError("GoodEarth could not be reached. Try again shortly.")
        self.calls.append(("", tool, dict(args or {})))
        return {"success": True, "service": "goodearth-mcp", "version": "test"}

    async def call(self, npub: str, tool: str, args: dict[str, Any] | None = None) -> dict[str, Any]:
        if self.unreachable:
            raise GoodEarthError("GoodEarth could not be reached. Try again shortly.")
        if npub not in self.connected:
            raise GoodEarthNotConnected(CONNECT_FIRST)
        payload = dict(args or {})
        self.calls.append((npub, tool, payload))
        if self.unfunded:
            raise GoodEarthError("Insufficient balance.", code="insufficient_balance")
        if tool == "parcel_outline":
            if self.parcel is None:
                return {
                    "success": True, "status": "not_found", "message": "No public parcel matched.",
                    "total": 0, "limit": int(payload.get("page_size") or 20), "offset": 0, "rows": [],
                    "geocode": self.geocode,
                }
            row = dict(self.parcel)
            text = " ".join(str(payload.get(key) or "") for key in ("description", "parcel_id", "address")).upper()
            hay = f"{row.get('parcel_id', '')} {row.get('record_id', '')} {row.get('address', '')}".upper()
            if text and not any(bit and bit in hay for bit in text.replace(",", " ").split()):
                return {
                    "success": True, "status": "not_found", "message": "No public parcel matched.",
                    "total": 0, "limit": int(payload.get("page_size") or 20), "offset": 0, "rows": [],
                    "geocode": self.geocode,
                }
            size = int(payload.get("page_size") or 20)
            page = int(payload.get("page") or 0)
            return {
                "success": True, "status": "ok", "message": "One public parcel matches.",
                "total": 1, "limit": size, "offset": page * size, "page": page, "page_size": size,
                "rows": [row], "geocode": self.geocode,
            }
        if tool == "block_save":
            payload = args or {}
            plot_id = payload.get("block") or f"blk-{len(self.plots) + 1}"
            row = {
                "block_id": plot_id,
                "name": payload.get("name"),
                "geometry": payload.get("geometry"),
            }
            self.plots.append(row)
            return {"success": True, "block": row, "block_id": plot_id}
        if tool == "block_list":
            return {"success": True, "blocks": list(self.plots), "total": len(self.plots)}
        if tool == "plot_station":
            block = str(payload.get("block") or "")
            plot = next(
                (row for row in self.plots if row.get("block_id") == block or row.get("name") == block),
                None,
            )
            if plot is None:
                raise GoodEarthError("No plot answers to that name.")
            station = self.plot_stations.get(str(plot.get("block_id") or "")) or {}
            station_id = str(payload.get("station_id") if payload.get("station_id") is not None else station.get("station_id") or "")
            if payload.get("station_id") is not None:
                if station_id:
                    self.plot_stations[str(plot.get("block_id") or "")] = {
                        "station_id": station_id,
                        "name": str(payload.get("name") or station_id),
                    }
                else:
                    self.plot_stations.pop(str(plot.get("block_id") or ""), None)
                station = self.plot_stations.get(str(plot.get("block_id") or "")) or {}
            return {
                "success": True,
                "block": plot.get("block_id"),
                "station_id": station.get("station_id") or "",
                "name": station.get("name") or "",
            }
        if tool == "plot_conditions":
            block = str(payload.get("block") or "")
            plot = next(
                (row for row in self.plots if row.get("block_id") == block or row.get("name") == block),
                None,
            )
            if plot is None:
                raise GoodEarthError("No plot answers to that name.")
            station = self.plot_stations.get(str(plot.get("block_id") or "")) or {}
            return {
                "success": True,
                "block": plot.get("block_id"),
                "station_id": station.get("station_id") or "",
                "station_name": station.get("name") or "",
                "readings": list(self.plot_readings),
                "observed_at": "2026-12-28T08:00:00Z",
            }
        if tool == "terrain_view":
            return dict(self.terrain or {"success": True, "elevation_m": {"min": 120, "max": 148}, "source": "test"})
        if tool == "soil_profile":
            return dict(self.soil or {"success": True, "coverage": "surveyed", "drainage": "well drained"})
        if tool == "almanac":
            return dict(self.climate or {"success": True, "temperature": {"now": 4.2, "unit": "°C"}})
        return {"success": True}
