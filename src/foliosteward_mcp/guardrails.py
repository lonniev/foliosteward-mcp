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

