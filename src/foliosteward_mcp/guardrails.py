"""Household secrets this service never returns."""

from __future__ import annotations

import re
from typing import Any

from foliosteward_mcp.errors import GuardrailError

_SECRET_KEY = re.compile(
    r"(alarm.?code|gate.?pin|door.?pin|lock.?code|pin.?code|camera.?feed|"
    r"camera.?url|rtsp|resident.?schedule|occupancy.?calendar|access.?code)",
    re.IGNORECASE,
)
_SECRET_VALUE = re.compile(
    r"(rtsp://|camera feed|alarm code|gate pin|lock code)",
    re.IGNORECASE,
)

FORBIDDEN_DEVICE_TYPES = frozenset({"camera", "nvr", "doorbell_camera"})
SAFE_STATE_KEYS = frozenset({
    "on",
    "open",
    "locked",
    "reachable",
    "battery",
    "battery_low",
    "leak",
    "motion",
    "temperature",
    "humidity",
    "contact",
    "occupancy_detected",
})


def looks_secret(key: str, value: str = "") -> bool:
    return bool(_SECRET_KEY.search(key or "") or _SECRET_VALUE.search(value or ""))


def refuse_secret_fields(fields: list[dict[str, str]]) -> None:
    for field in fields:
        if looks_secret(field.get("key", ""), field.get("value", "")):
            raise GuardrailError(
                "FolioSteward never stores or returns alarm codes, gate PINs, "
                "camera feeds, or resident schedules."
            )


def redact_mapping(data: dict[str, Any]) -> dict[str, Any]:
    clean: dict[str, Any] = {}
    for key, value in data.items():
        if looks_secret(str(key), str(value) if not isinstance(value, (dict, list)) else ""):
            continue
        if isinstance(value, dict):
            clean[key] = redact_mapping(value)
        elif isinstance(value, list):
            clean[key] = [
                redact_mapping(item) if isinstance(item, dict) else item
                for item in value
                if not (isinstance(item, str) and looks_secret("", item))
            ]
        else:
            clean[key] = value
    return clean


def safe_device_state(raw: Any) -> dict[str, Any]:
    if raw in (None, ""):
        return {}
    if not isinstance(raw, dict):
        raise GuardrailError("device state must be an object")
    out: dict[str, Any] = {}
    for key, value in raw.items():
        name = str(key)
        if looks_secret(name, str(value)):
            continue
        if name not in SAFE_STATE_KEYS:
            continue
        if isinstance(value, (str, int, float, bool)) or value is None:
            out[name] = value
    return out
