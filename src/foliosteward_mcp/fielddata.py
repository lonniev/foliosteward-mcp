"""FolioSteward as an ordinary client of the FieldData MCP.

FieldData's published tools are the contract; ``peer`` holds the connection.
"""

from __future__ import annotations

from typing import Any

from foliosteward_mcp.peer import Peer, PeerError

MCP_URL = "https://fielddata-mcp.fastmcp.app/mcp"
CONNECT_FIRST = (
    "Connect FieldData first: FolioSteward sends one Nostr message to approve reading your stations."
)


class FieldDataError(PeerError):
    """FieldData could not answer. Never carries a token."""

    default_code = "fielddata_unavailable"


class FieldDataNotConnected(FieldDataError):
    """This patron has no working connection to FieldData."""


FIELDDATA = Peer(
    name="FieldData",
    mcp_url=MCP_URL,
    prefix="fielddata_",
    connect_first=CONNECT_FIRST,
    reason="FolioSteward is asking to read your FieldData stations for estate weather.",
    error=FieldDataError,
    not_connected=FieldDataNotConnected,
)


class MemoryFieldData:
    """Test double. Unreachable mode raises the same clean error as live."""

    def __init__(self) -> None:
        self.connected: set[str] = set()
        self.unreachable = False
        self.stations = [{"station_id": "station-1", "name": "Manor mast"}]
        self.readings = [
            {"sensor_kind": "air_temperature", "quantity": 6.2, "unit": "°C", "observed_at": "2026-12-28T08:00:00Z"},
            {"sensor_kind": "relative_humidity", "quantity": 81, "unit": "%", "observed_at": "2026-12-28T08:00:00Z"},
        ]

    async def connect(self, npub: str) -> dict[str, Any]:
        if self.unreachable:
            raise FieldDataError("FieldData could not be reached. Try again shortly.")
        return {"phrase": "folio-phrase", "relay": "wss://relay.example"}

    async def finish_connect(self, npub: str, phrase: str) -> None:
        if phrase != "folio-phrase":
            raise FieldDataError("No reply was found yet.")
        self.connected.add(npub)

    async def call(self, npub: str, tool: str, args: dict[str, Any] | None = None) -> dict[str, Any]:
        if self.unreachable:
            raise FieldDataError("FieldData could not be reached. Try again shortly.")
        if npub not in self.connected:
            raise FieldDataNotConnected(CONNECT_FIRST)
        if tool == "list_stations":
            return {"success": True, "stations": self.stations}
        if tool == "current":
            return {"success": True, "station": self.stations[0], "readings": self.readings}
        return {"success": True}
