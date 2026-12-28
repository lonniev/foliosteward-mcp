"""Apple Home device snapshots. A server cannot reach HomeKit directly.

An iOS HomeKit bridge (built later, for example in Pricing Studio on iPhone)
posts a signed snapshot. This module verifies the signer, stores safe status,
and derives alerts. Lock codes and camera feeds are dropped.
"""

from __future__ import annotations

import json
from typing import Any

from foliosteward_mcp.errors import FolioError
from foliosteward_mcp.guardrails import FORBIDDEN_DEVICE_TYPES, looks_secret, safe_device_state
from foliosteward_mcp.store import FolioStore, new_id, now_iso
from foliosteward_mcp.validate import clip, require_id, require_npub

SNAPSHOT_KIND = "home_snapshot"


def parse_snapshot(raw: str | dict[str, Any]) -> dict[str, Any]:
    if isinstance(raw, str):
        try:
            data = json.loads(raw)
        except json.JSONDecodeError as exc:
            raise FolioError("snapshot must be JSON") from exc
    elif isinstance(raw, dict):
        data = raw
    else:
        raise FolioError("snapshot must be an object")
    if data.get("kind") not in (None, "", SNAPSHOT_KIND):
        raise FolioError("snapshot kind must be home_snapshot")
    property_id = require_id(str(data.get("property_id") or ""), field="property_id")
    devices = data.get("devices")
    if not isinstance(devices, list):
        raise FolioError("snapshot devices must be a list")
    if len(devices) > 200:
        raise FolioError("a snapshot may carry at most 200 devices")
    cleaned = []
    for item in devices:
        if not isinstance(item, dict):
            raise FolioError("each device must be an object")
        device_type = clip(str(item.get("type") or item.get("device_type") or ""), field="type", required=True).lower()
        if device_type in FORBIDDEN_DEVICE_TYPES or looks_secret(device_type):
            continue
        accessory = clip(str(item.get("accessory") or item.get("name") or ""), field="accessory", required=True)
        if looks_secret(accessory):
            continue
        cleaned.append({
            "id": clip(str(item.get("id") or item.get("accessory_id") or ""), field="device id") or new_id("dev"),
            "accessory": accessory,
            "room": clip(str(item.get("room") or ""), field="room"),
            "device_type": device_type,
            "reachable": bool(item.get("reachable", True)),
            "state": safe_device_state(item.get("state") or {}),
            "last_seen": clip(str(item.get("last_seen") or data.get("captured_at") or now_iso()), field="last_seen"),
        })
    return {
        "property_id": property_id,
        "captured_at": clip(str(data.get("captured_at") or now_iso()), field="captured_at"),
        "devices": cleaned,
    }


def verify_snapshot_event(event: dict[str, Any], bridge_npub: str) -> None:
    from tollbooth.nostr_credentials import _verify_signed_layer
    from tollbooth.npub import npub_to_hex

    if not event:
        raise FolioError("snapshot is missing its signed event")
    if event.get("pubkey") != npub_to_hex(bridge_npub):
        raise FolioError("snapshot was not signed by the authorized bridge npub")
    try:
        _verify_signed_layer(event, "home snapshot")
    except Exception as exc:
        raise FolioError(f"snapshot signature does not verify: {exc}") from exc


async def ingest_snapshot(
    store: FolioStore,
    *,
    steward: str,
    office_id: str,
    bridge_npub: str,
    snapshot: str | dict[str, Any],
    event: dict[str, Any],
) -> dict[str, Any]:
    steward = require_npub(steward)
    bridge_npub = require_npub(bridge_npub, field="bridge_npub")
    office_id = require_id(office_id, field="office_id")
    if not await store.bridge_allowed(steward, office_id, bridge_npub):
        raise FolioError("this npub is not an authorized Home bridge for the family office")
    verify_snapshot_event(event, bridge_npub)
    parsed = parse_snapshot(snapshot)
    await store.get_row("properties", steward, parsed["property_id"])
    saved = []
    for device in parsed["devices"]:
        row = await store.upsert("devices", steward, {
            **device,
            "office_id": office_id,
            "property_id": parsed["property_id"],
        })
        saved.append(row)
    return {
        "success": True,
        "property_id": parsed["property_id"],
        "captured_at": parsed["captured_at"],
        "accepted": len(saved),
        "event_id": event.get("id") or "",
    }


def alerts_for(devices: list[dict[str, Any]]) -> list[dict[str, Any]]:
    alerts: list[dict[str, Any]] = []
    for device in devices:
        state = device.get("state") or {}
        reasons = []
        if device.get("reachable") is False:
            reasons.append("offline")
        battery = state.get("battery")
        if state.get("battery_low") is True or (isinstance(battery, (int, float)) and battery <= 15):
            reasons.append("low_battery")
        if state.get("open") is True or state.get("contact") == "open":
            reasons.append("open")
        if state.get("leak") is True:
            reasons.append("leak")
        if reasons:
            alerts.append({
                "device_id": device.get("id"),
                "accessory": device.get("accessory"),
                "room": device.get("room"),
                "property_id": device.get("property_id"),
                "reasons": reasons,
                "last_seen": device.get("last_seen"),
            })
    return alerts
