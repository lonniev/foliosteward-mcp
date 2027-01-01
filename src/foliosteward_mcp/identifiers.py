"""What tells one asset from every other: a VIN, a hull number, a tail number, a serial."""

from __future__ import annotations

import json
import re
from typing import Any

from foliosteward_mcp.errors import FolioError
from foliosteward_mcp.validate import clip

IDENTIFIER_KINDS = ("vin", "hin", "tail_number", "imo_number", "serial_number", "registration", "other")
# Issued once across every maker, so two assets cannot share one. A serial number can repeat between makers.
UNIQUE_KINDS = ("vin", "hin", "tail_number", "imo_number")
MAX_IDENTIFIERS = 10
MAX_VALUE = 60

_VIN = re.compile(r"^[A-HJ-NPR-Z0-9]{17}$")
_VIN_WEIGHTS = (8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2)
_VIN_LETTERS = dict(zip("ABCDEFGHJKLMNPRSTUVWXYZ", (1, 2, 3, 4, 5, 6, 7, 8, 1, 2, 3, 4, 5, 7, 9, 2, 3, 4, 5, 6, 7, 8, 9), strict=True))


def vin_check_digit_ok(vin: str) -> bool:
    """True when the ninth character proves the rest. North American VINs carry one; others may not."""
    if not _VIN.match(vin):
        return False
    total = sum((int(c) if c.isdigit() else _VIN_LETTERS[c]) * w for c, w in zip(vin, _VIN_WEIGHTS, strict=True))
    return vin[8] == "0123456789X"[total % 11]


def normalize_identifier(kind: Any, value: Any) -> dict[str, str]:
    name = str(kind or "").strip().lower().replace("-", "_").replace(" ", "_")
    if name not in IDENTIFIER_KINDS:
        raise FolioError(f"identifier kind must be one of: {', '.join(IDENTIFIER_KINDS)}")
    text = clip(value, field=f"{name} identifier", required=True, limit=MAX_VALUE)
    if name == "vin":
        text = re.sub(r"[\s-]", "", text).upper()
        if not _VIN.match(text):
            raise FolioError(
                "A VIN is 17 letters and digits and never uses I, O, or Q. "
                "For a vehicle built before 1981, use serial_number."
            )
    elif name in {"hin", "tail_number", "imo_number"}:
        text = text.upper()
    return {"kind": name, "value": text}


def parse_identifiers(raw: Any) -> list[dict[str, str]]:
    """A list of {kind, value}, or that list as JSON. Repeats collapse."""
    if raw in (None, ""):
        return []
    if isinstance(raw, str):
        try:
            raw = json.loads(raw)
        except json.JSONDecodeError as exc:
            raise FolioError('identifiers must be a list such as [{"kind": "vin", "value": "..."}]') from exc
    if not isinstance(raw, list) or not all(isinstance(item, dict) for item in raw):
        raise FolioError('identifiers must be a list such as [{"kind": "vin", "value": "..."}]')
    out: list[dict[str, str]] = []
    for item in raw:
        entry = normalize_identifier(item.get("kind"), item.get("value"))
        if entry not in out:
            out.append(entry)
    if len(out) > MAX_IDENTIFIERS:
        raise FolioError(f"An asset may hold at most {MAX_IDENTIFIERS} identifiers")
    return out


def stored_identifiers(row: dict[str, Any]) -> list[dict[str, str]]:
    raw = row.get("identifiers")
    if isinstance(raw, str):
        try:
            raw = json.loads(raw)
        except json.JSONDecodeError:
            return []
    return [item for item in raw if isinstance(item, dict)] if isinstance(raw, list) else []


def identifier_warnings(identifiers: list[dict[str, str]]) -> list[str]:
    return [
        f"VIN {item['value']} fails its check digit. Compare it with the document. Some vehicles built for other markets carry no check digit."
        for item in identifiers if item["kind"] == "vin" and not vin_check_digit_ok(item["value"])
    ]


def identifiers_text(row: dict[str, Any]) -> str:
    return "; ".join(f"{item.get('kind')} {item.get('value')}" for item in stored_identifiers(row))
