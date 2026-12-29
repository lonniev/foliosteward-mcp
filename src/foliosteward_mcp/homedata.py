"""FolioSteward reads a home's HomeData as a peer.

The HomeData app on a Mac in the house gift-wraps snapshots to the HomeData
MCP's reader npub; FolioSteward never opens a wrap itself. It asks HomeData:
``agent_status`` (free, no identity) for when the agent last published, and
``latest_snapshot`` (metered, owners only) as the calling patron for the
devices and readings, which it boils down to counts and ranges.
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from foliosteward_mcp.peer import Peer, PeerError

MCP_URL = "https://homedata-mcp.fastmcp.app/mcp"
CONNECT_FIRST = (
    "Connect HomeData first: FolioSteward sends one Nostr message to approve reading your home's sensors."
)
#: How far back latest_snapshot looks: everything the relays still hold.
WITHIN_HOURS = 120
#: With no typical gap yet, an agent heard from inside this long is live.
_LIVE_FLOOR_SECONDS = 3600


class HomeDataError(PeerError):
    """HomeData could not answer. Never carries a token."""

    default_code = "homedata_unavailable"


class HomeDataNotConnected(HomeDataError):
    """This patron has no working connection to HomeData."""


HOMEDATA = Peer(
    name="HomeData",
    mcp_url=MCP_URL,
    prefix="homedata_",
    connect_first=CONNECT_FIRST,
    reason="FolioSteward is asking to read your home's HomeData sensors for its property card.",
    error=HomeDataError,
    not_connected=HomeDataNotConnected,
)

# HAP characteristic types (the first block of the UUID) FolioSteward summarizes.
# A numeric kind reports its range; a state kind counts devices in the named state.
_NUMERIC = {
    "00000011": ("temperature", "Temperature"),
    "00000010": ("humidity", "Humidity"),
    "0000006B": ("light", "Light"),
}
_STATE = {
    "0000006A": ("contact", "Contact", "open", 1),
    "00000022": ("motion", "Motion", "moving", True),
    "00000071": ("occupancy", "Occupancy", "occupied", 1),
    "00000070": ("leak", "Leak", "wet", 1),
    "00000076": ("smoke", "Smoke", "smoke", 1),
    "00000069": ("carbon_monoxide", "Carbon monoxide", "detected", 1),
}


def _kind(reading: dict[str, Any]) -> str:
    return str(reading.get("characteristic_type") or "")[:8].upper()


def _number(value: Any) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    return float(value)


def summarize_snapshot(snapshot: dict[str, Any]) -> dict[str, Any]:
    """Counts and ranges from one snapshot. No device names, rooms or owners leave here."""
    devices = [d for d in snapshot.get("devices") or [] if isinstance(d, dict)]
    numeric: dict[str, dict[str, Any]] = {}
    states: dict[str, dict[str, Any]] = {}
    for device in devices:
        for reading in device.get("readings") or []:
            if not isinstance(reading, dict):
                continue
            kind = _kind(reading)
            value = reading.get("value")
            if kind in _NUMERIC and (number := _number(value)) is not None:
                key, label = _NUMERIC[kind]
                row = numeric.setdefault(key, {"kind": key, "label": label, "count": 0,
                                               "min": number, "max": number, "unit": reading.get("unit") or ""})
                row["count"] += 1
                row["min"] = min(row["min"], number)
                row["max"] = max(row["max"], number)
            elif kind in _STATE and value is not None:
                key, label, active_label, active_value = _STATE[kind]
                row = states.setdefault(key, {"kind": key, "label": label, "count": 0,
                                              "active": 0, "active_label": active_label})
                row["count"] += 1
                row["active"] += int(value == active_value)
    reachable = sum(1 for d in devices if d.get("reachable") is not False)
    return {
        "home": str(snapshot.get("home") or ""),
        "taken_at": str(snapshot.get("taken_at") or ""),
        "devices": len(devices),
        "reachable": reachable,
        "unreachable": len(devices) - reachable,
        "low_battery": sum(1 for d in devices if isinstance(d.get("battery"), dict) and d["battery"].get("low")),
        "sensors": [*numeric.values(), *states.values()],
    }


def _seconds_since(stamp: str, now: datetime) -> float | None:
    try:
        when = datetime.fromisoformat(stamp)
    except (AttributeError, ValueError):
        return None
    if when.tzinfo is None:
        when = when.replace(tzinfo=UTC)
    return (now - when).total_seconds()


def agent_presence(status: dict[str, Any], now: datetime | None = None) -> dict[str, Any]:
    """HomeData's agent_status as a badge: live, quiet (publishing, but late), or silent."""
    newest = str(status.get("newest_at") or "")
    gap = status.get("typical_gap_seconds")
    age = _seconds_since(newest, now or datetime.now(UTC)) if newest else None
    if age is None:
        state = "silent"
    else:
        window = max(3 * float(gap), _LIVE_FLOOR_SECONDS) if isinstance(gap, (int, float)) and gap > 0 else _LIVE_FLOOR_SECONDS
        state = "live" if age <= window else "quiet"
    return {
        "state": state,
        "last_seen": newest,
        "snapshots": int(status.get("snapshots") or 0),
        "typical_gap_seconds": gap if isinstance(gap, (int, float)) else None,
        "relays": [str(r) for r in status.get("relays") or []],
        "note": str(status.get("note") or ""),
    }


class MemoryHomeData:
    """Test double for the HomeData MCP. Unreachable mode raises the same clean error as live."""

    def __init__(self) -> None:
        self.connected: set[str] = set()
        self.owners: set[str] = set()
        self.unreachable = False
        self.status: dict[str, Any] = {"relays": [], "snapshots": 0, "times": [], "typical_gap_seconds": None}
        self.snapshot: dict[str, Any] | None = None
        self.calls: list[tuple[str, str, dict[str, Any]]] = []

    async def is_connected(self, npub: str) -> bool:
        return npub in self.connected

    async def connect(self, npub: str) -> dict[str, Any]:
        if self.unreachable:
            raise HomeDataError(HOMEDATA.unreachable)
        return {"phrase": "folio-home-phrase", "relay": "wss://relay.example"}

    async def finish_connect(self, npub: str, phrase: str) -> None:
        if phrase != "folio-home-phrase":
            raise HomeDataError("No reply was found yet.")
        self.connected.add(npub)

    async def free(self, tool: str, args: dict[str, Any] | None = None) -> dict[str, Any]:
        if self.unreachable:
            raise HomeDataError(HOMEDATA.unreachable)
        self.calls.append(("", tool, dict(args or {})))
        if tool == "agent_status":
            return dict(self.status)
        return {"success": True, "service": "homedata-mcp", "version": "test"}

    async def call(self, npub: str, tool: str, args: dict[str, Any] | None = None) -> dict[str, Any]:
        if self.unreachable:
            raise HomeDataError(HOMEDATA.unreachable)
        if npub not in self.connected:
            raise HomeDataNotConnected(CONNECT_FIRST)
        self.calls.append((npub, tool, dict(args or {})))
        if tool == "latest_snapshot":
            if npub not in self.owners:
                raise HomeDataError(
                    "this npub is not an owner of that home; add it to the owners in the HomeData app",
                    code="homedata_refused",
                )
            if self.snapshot is None:
                raise HomeDataError("no snapshot from this home in that time", code="homedata_refused")
            return dict(self.snapshot)
        return {"success": True}
