"""The sales and listings a valuation rests on, kept as records and not as prose."""

from __future__ import annotations

import json
import math
import re
from typing import Any

from foliosteward_mcp.errors import FolioError
from foliosteward_mcp.validate import clip, one_of, require_iso_date

# A recorded or reported sale, or only what a seller asks.
COMPARABLE_BASES = ("sold", "asking")
MAX_COMPARABLES = 12
SHAPE = '[{"label": "...", "price_usd": 0, "basis": "sold", "on": "YYYY-MM-DD", "source": "...", "url": "https://..."}]'

_WEB = re.compile(r"^https://[^\s]{1,500}$", re.IGNORECASE)


def _price(value: Any) -> float:
    try:
        amount = float(value)
    except (TypeError, ValueError) as exc:
        raise FolioError("Each comparable needs price_usd as a number") from exc
    if isinstance(value, bool) or not math.isfinite(amount) or amount <= 0:
        raise FolioError("A comparable's price_usd must be more than zero")
    return amount


def parse_comparables(raw: Any) -> list[dict[str, Any]]:
    """A list of comparables, or that list as JSON."""
    if isinstance(raw, str):
        try:
            raw = json.loads(raw)
        except json.JSONDecodeError as exc:
            raise FolioError(f"comparables must be a list such as {SHAPE}") from exc
    if not isinstance(raw, list) or not all(isinstance(item, dict) for item in raw):
        raise FolioError(f"comparables must be a list such as {SHAPE}")
    if len(raw) > MAX_COMPARABLES:
        raise FolioError(f"A valuation may hold at most {MAX_COMPARABLES} comparables")
    out = []
    for item in raw:
        url = clip(str(item.get("url") or ""), field="comparable url", limit=500)
        if url and not _WEB.match(url):
            raise FolioError("A comparable's url must start with https://")
        out.append({
            "label": clip(str(item.get("label") or ""), field="comparable label", limit=120, required=True),
            "price_usd": _price(item.get("price_usd")),
            "basis": one_of(str(item.get("basis") or ""), COMPARABLE_BASES, field="comparable basis"),
            "on": require_iso_date(str(item.get("on") or ""), field="comparable on", required=False),
            "detail": clip(str(item.get("detail") or ""), field="comparable detail", limit=160),
            "source": clip(str(item.get("source") or ""), field="comparable source", limit=120),
            "url": url,
        })
    return out
