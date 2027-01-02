"""FolioSteward reads a home's HomeData as a peer.

The HomeData app gift-wraps snapshots to the HomeData MCP's reader npub;
FolioSteward never opens a wrap itself. The Residence card asks HomeData
``home_status`` (metered, owners and readers) keyed by ``home.id``, and
``my_homes`` (free) for the link picker. ``latest_snapshot`` stays for the
older property badge only.
"""

from __future__ import annotations

import json
import time
from datetime import UTC, datetime
from typing import Any

from foliosteward_mcp.peer import (
    PHRASE_PENDING,
    PROOF_MISSING,
    RELAY_DOWN,
    Peer,
    PeerError,
    finish_reason,
)

MCP_URL = "https://homedata-mcp.fastmcp.app/mcp"
CONNECT_FIRST = (
    "Connect HomeData first: FolioSteward sends one Nostr message to approve reading your home's sensors."
)
UNAVAILABLE = "HomeData is not available. Try later."
NO_ACCESS = "This npub is not an owner or a reader of that home."
#: How far back latest_snapshot looks: everything the relays still hold.
WITHIN_HOURS = 120
#: home_status is a badge read; cache it per caller for a few minutes.
STATUS_CACHE_SECONDS = 180
PUBLISHING_LABEL = {"live": "Live", "late": "Stale", "silent": "Silent"}
_STATUS_CACHE: dict[tuple[str, str], tuple[float, dict[str, Any]]] = {}
#: With no typical gap yet, an agent heard from inside this long is live.
_LIVE_FLOOR_SECONDS = 3600
#: Camera and lock accessories stay off the residence card.
_BLOCKED_ACCESSORY = ("camera", "lock", "alarm", "garage door")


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
#: What one device says for itself on the owner's card, beyond the summarized kinds.
_DEVICE_KINDS = {
    **{code: row[0] for code, row in (_NUMERIC | _STATE).items()},
    "00000035": "target_temperature",
    "0000000F": "heating",  # 0 idle, 1 heating, 2 cooling
    "00000033": "climate_mode",  # 0 off
    "00000025": "power",
    "000000B0": "active",
    "00000008": "brightness",
    "00000029": "fan_speed",
    "0000006D": "position",  # blinds and shades, percent open
    "00000093": "carbon_dioxide",
    "00000095": "air_quality",  # 1 excellent to 5 poor
}
_ANY_ON = {"power", "active", *(row[0] for row in _STATE.values())}
#: HAP services that say what a device is.
_DEVICE_TYPES = {
    "0000004A": "thermostat", "000000BC": "thermostat", "00000043": "light", "00000040": "fan", "000000B7": "fan",
    "0000008C": "shade", "00000047": "outlet", "00000049": "switch",
}


def _hap(uuid: Any) -> str:
    """The first block of a HAP UUID; the short form ("11") reads the same as the long one."""
    return str(uuid or "").split("-")[0].upper().zfill(8)


def _kind(reading: dict[str, Any]) -> str:
    return _hap(reading.get("characteristic_type"))


def device_readings(device: dict[str, Any]) -> list[dict[str, Any]]:
    """One row per kind a device reports. A device with several outlets or sensors is on if any is."""
    rows: dict[str, dict[str, Any]] = {}
    for reading in device.get("readings") or []:
        if not isinstance(reading, dict) or (kind := _DEVICE_KINDS.get(_kind(reading))) is None:
            continue
        value = reading.get("value")
        value = int(value) if isinstance(value, bool) else _number(value)
        if value is None:
            continue
        row = {"kind": kind, "value": value, "unit": str(reading.get("unit") or "")}
        if kind not in rows or (kind in _ANY_ON and value > rows[kind]["value"]):
            rows[kind] = row
    return list(rows.values())


def device_type(device: dict[str, Any]) -> str:
    """What a device is, from the HAP services its readings came from. Blank for a plain sensor or bridge."""
    services = {_hap(r.get("service_type")) for r in device.get("readings") or [] if isinstance(r, dict)}
    return next((name for code, name in _DEVICE_TYPES.items() if code in services), "")


def _number(value: Any) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    return float(value)


def _blocked_device(device: dict[str, Any]) -> bool:
    name = f"{device.get('accessory') or ''} {device.get('room') or ''}".lower()
    return any(bit in name for bit in _BLOCKED_ACCESSORY)


def residence_view(snapshot: dict[str, Any]) -> dict[str, Any]:
    """Rooms, devices and what each one reads, from one snapshot, for a home owner. No cameras, locks, or alarm codes."""
    devices = [d for d in snapshot.get("devices") or [] if isinstance(d, dict) and not _blocked_device(d)]
    rooms: dict[str, list[dict[str, Any]]] = {}
    shown = []
    for device in devices:
        room = str(device.get("room") or "Unassigned")
        item = {
            "name": str(device.get("accessory") or device.get("name") or "Device"),
            "room": room,
            "reachable": device.get("reachable") is not False,
            "low_battery": bool(isinstance(device.get("battery"), dict) and device["battery"].get("low")),
            "type": device_type(device),
            "readings": device_readings(device),
        }
        rooms.setdefault(room, []).append(item)
        shown.append(item)
    home = snapshot.get("home")
    home_name = home.get("name") if isinstance(home, dict) else str(home or "")
    home_id = str(snapshot.get("home_id") or (home.get("id") if isinstance(home, dict) else "") or "")
    return {
        "home": str(home_name or ""),
        "home_id": home_id,
        "taken_at": str(snapshot.get("taken_at") or ""),
        "devices": shown,
        "rooms": [{"name": name, "devices": items} for name, items in rooms.items()],
        "summary": summarize_snapshot(snapshot),
    }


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


def reset_status_cache() -> None:
    _STATUS_CACHE.clear()


def publishing_label(value: str) -> str:
    return PUBLISHING_LABEL.get(str(value or ""), "Silent")


def present_home_status(answer: dict[str, Any]) -> dict[str, Any]:
    """Residence view of home_status. Attention (device names) stays owner-only."""
    role = str(answer.get("role") or "")
    summary = dict(answer.get("summary") or {})
    if role != "owner":
        summary.pop("attention", None)
        summary.pop("rooms", None)
        summary.pop("device_rows", None)
    elif not summary.get("rooms") and isinstance(answer.get("rooms"), list):
        summary["rooms"] = answer.get("rooms")
        summary["device_rows"] = answer.get("device_rows") or answer.get("devices") or []
    publishing = str(answer.get("publishing") or "silent")
    return {
        "key": str(answer.get("key") or answer.get("home_id") or ""),
        "home_id": str(answer.get("home_id") or ""),
        "home": str(answer.get("home") or ""),
        "role": role,
        "last_snapshot_at": str(answer.get("last_snapshot_at") or ""),
        "typical_gap_seconds": answer.get("typical_gap_seconds"),
        "publishing": publishing,
        "publishing_label": publishing_label(publishing),
        "agents": [dict(row) for row in answer.get("agents") or [] if isinstance(row, dict)],
        "summary": summary,
    }


def is_no_access(exc: HomeDataError) -> bool:
    text = str(exc).lower()
    return any(bit in text for bit in ("not an owner", "not a reader", "owner or a reader", "no snapshot"))


def is_missing_tool(exc: HomeDataError) -> bool:
    text = str(exc).lower()
    return any(bit in text for bit in ("unknown tool", "not found", "no tool", "home_status"))


async def cached_home_status(homedata: Any, caller: str, home_id: str) -> dict[str, Any]:
    """home_status for one caller and home.id, reused for a few minutes."""
    key = (caller, home_id)
    now = time.time()
    hit = _STATUS_CACHE.get(key)
    if hit and hit[0] > now:
        return dict(hit[1])
    answer = await homedata.call(caller, "home_status", {"home_id": home_id})
    presented = present_home_status(answer)
    _STATUS_CACHE[key] = (now + STATUS_CACHE_SECONDS, presented)
    return dict(presented)


MISMATCH = "HomeData agent key doesn't match its NIP-05."


def homes_of(row: dict[str, Any] | None) -> list[dict[str, str]]:
    """Homes linked to a property or asset. A lone homedata_home_id is the first link."""
    row = row or {}
    homes: list[dict[str, str]] = []
    seen: set[str] = set()
    raw = row.get("homedata_homes")
    if isinstance(raw, str) and raw.strip():
        try:
            raw = json.loads(raw)
        except json.JSONDecodeError:
            raw = []
    if isinstance(raw, list):
        for item in raw:
            if isinstance(item, str):
                home_id, label = item.strip(), ""
            elif isinstance(item, dict):
                home_id = str(item.get("home_id") or item.get("id") or "").strip()
                label = str(item.get("label") or "").strip()
            else:
                continue
            if not home_id or home_id in seen:
                continue
            seen.add(home_id)
            homes.append({"home_id": home_id, "label": label})
    legacy = str(row.get("homedata_home_id") or "").strip()
    if legacy and legacy not in seen:
        homes.insert(0, {"home_id": legacy, "label": ""})
    return homes


def apply_homes(row: dict[str, Any], homes: list[dict[str, str]]) -> dict[str, Any]:
    """Write the many-to-many list and keep homedata_home_id as the first link."""
    cleaned = homes_of({"homedata_homes": homes, "homedata_home_id": ""})
    row["homedata_homes"] = cleaned
    row["homedata_home_id"] = cleaned[0]["home_id"] if cleaned else ""
    return row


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
        self.homes: list[dict[str, Any]] = []
        self.home_status_by_id: dict[str, dict[str, Any]] = {}
        self.readers: set[str] = set()
        self.missing_home_status = False
        self.finish_error = ""
        self.proof_held = True
        self.calls: list[tuple[str, str, dict[str, Any]]] = []

    async def is_connected(self, npub: str) -> bool:
        return npub in self.connected

    async def is_proven(self, npub: str) -> bool:
        return npub in self.connected

    async def connect(self, npub: str) -> dict[str, Any]:
        if self.unreachable:
            raise HomeDataError(HOMEDATA.unreachable)
        return {
            "phrase": "folio-home-phrase",
            "relay": "wss://relay.example",
            "relays": ["wss://relay.example", "wss://offchain.pub"],
        }

    async def finish_connect(self, npub: str, phrase: str) -> None:
        if self.unreachable:
            raise HomeDataError(RELAY_DOWN)
        if self.finish_error:
            raise HomeDataError(finish_reason(error=self.finish_error))
        if phrase != "folio-home-phrase":
            raise HomeDataError(PHRASE_PENDING)
        if not self.proof_held:
            raise HomeDataError(PROOF_MISSING)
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
        payload = dict(args or {})
        self.calls.append((npub, tool, payload))
        if tool == "my_homes":
            homes = [dict(home) for home in self.homes]
            limit = max(1, min(int(payload.get("limit") or 20), 50))
            offset = max(0, int(payload.get("offset") or 0))
            page = homes[offset : offset + limit]
            return {"success": True, "homes": page, "total": len(homes), "limit": limit, "offset": offset}
        if tool == "home_status":
            if self.missing_home_status:
                raise HomeDataError("unknown tool homedata_home_status", code="homedata_unavailable")
            home_id = str(payload.get("home_id") or "")
            if not home_id:
                raise HomeDataError("home_id is required", code="homedata_refused")
            if npub in self.owners:
                role = "owner"
            elif npub in self.readers:
                role = "reader"
            else:
                raise HomeDataError(
                    "this npub is not an owner or a reader of that home; add it in the HomeData app",
                    code="homedata_refused",
                )
            row = dict(self.home_status_by_id.get(home_id) or {})
            if not row:
                raise HomeDataError("no snapshot from this home in that time", code="homedata_refused")
            row["role"] = role
            summary = dict(row.get("summary") or {})
            if role != "owner":
                summary.pop("attention", None)
            row["summary"] = summary
            return row
        if tool == "latest_snapshot":
            if npub not in self.owners:
                raise HomeDataError(
                    "this npub is not an owner of that home; add it to the owners in the HomeData app",
                    code="homedata_refused",
                )
            if self.snapshot is None:
                raise HomeDataError("no snapshot from this home in that time", code="homedata_refused")
            home_id = str(payload.get("home_id") or "")
            agent_npub = str(payload.get("agent_npub") or "")
            snap_home = self.snapshot.get("home")
            snap_id = str(self.snapshot.get("home_id") or (snap_home.get("id") if isinstance(snap_home, dict) else "") or "")
            if home_id and snap_id and home_id != snap_id:
                raise HomeDataError("no snapshot from this home in that time", code="homedata_refused")
            if not home_id and agent_npub and self.homes:
                known = {str(h.get("agent_npub") or "") for h in self.homes}
                if agent_npub not in known and known:
                    raise HomeDataError("no snapshot from this home in that time", code="homedata_refused")
            return dict(self.snapshot)
        return {"success": True}
