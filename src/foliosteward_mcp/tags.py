"""Free-form holding tags. Legacy asset categories map onto tags."""

from __future__ import annotations

import json
import re
from typing import Any

from foliosteward_mcp.errors import FolioError
from foliosteward_mcp.validate import ASSET_CATEGORIES, clip

MAX_TAGS = 20
MAX_TAG = 40
MATCH_MODES = ("all", "any")
CATEGORY_TAGS = {
    "house": "House",
    "yacht": "Yacht",
    "plane": "Plane",
    "auto": "Auto",
    "golf": "Golf",
    "falconry": "Falconry",
    "fine_art": "Fine art",
    "boat": "Boat",
    "real_estate": "Real estate",
    "property": "Property",
}
_SPACE = re.compile(r"\s+")
_TAG_OK = re.compile(r"^[\w][\w .'-]{0,39}$", re.UNICODE)


def tag_key(value: str) -> str:
    return _SPACE.sub(" ", (value or "").strip().lstrip("#").strip()).casefold()


def normalize_tag(value: str, *, field: str = "tag") -> str:
    text = _SPACE.sub(" ", str(value or "").strip().lstrip("#").strip())
    if not text:
        raise FolioError(f"{field} is required")
    if len(text) > MAX_TAG:
        raise FolioError(f"{field} must be at most {MAX_TAG} characters")
    if not _TAG_OK.match(text):
        raise FolioError(f"{field} may use letters, numbers, spaces, dots, apostrophes, or hyphens")
    return text


def parse_tags(raw: Any, *, field: str = "tags") -> list[str]:
    if raw in (None, ""):
        return []
    values: list[Any]
    if isinstance(raw, str):
        text = raw.strip()
        if text.startswith("["):
            try:
                parsed = json.loads(text)
            except json.JSONDecodeError as exc:
                raise FolioError(f"{field} must be a list or a comma-separated string") from exc
            if not isinstance(parsed, list):
                raise FolioError(f"{field} must be a list or a comma-separated string")
            values = parsed
        else:
            values = [part for part in text.split(",") if part.strip()]
    elif isinstance(raw, (list, tuple)):
        values = list(raw)
    else:
        raise FolioError(f"{field} must be a list or a comma-separated string")
    out: list[str] = []
    seen: set[str] = set()
    for item in values:
        tag = normalize_tag(str(item), field=field)
        key = tag_key(tag)
        if key in seen:
            continue
        seen.add(key)
        out.append(tag)
    if len(out) > MAX_TAGS:
        raise FolioError(f"{field} may hold at most {MAX_TAGS} tags")
    return out


def stored_tags(row: dict[str, Any]) -> list[str] | None:
    raw = row.get("tags")
    if raw in (None, ""):
        return None
    if isinstance(raw, str):
        try:
            raw = json.loads(raw)
        except json.JSONDecodeError:
            return parse_tags(raw)
    if isinstance(raw, list):
        return parse_tags(raw)
    return None


def category_tag(category: str) -> str:
    text = (category or "").strip()
    if not text:
        return ""
    slug = text.lower().replace("-", "_").replace(" ", "_")
    if slug in CATEGORY_TAGS:
        return CATEGORY_TAGS[slug]
    return normalize_tag(text.replace("_", " "))


def derive_tags(kind: str, row: dict[str, Any]) -> list[str]:
    existing = stored_tags(row)
    if existing is not None:
        return existing
    if kind == "properties":
        return ["Property"]
    category = str(row.get("category") or "").strip()
    if not category:
        return []
    try:
        return [category_tag(category)]
    except FolioError:
        return []


def with_tags(kind: str, row: dict[str, Any]) -> dict[str, Any]:
    out = dict(row)
    out["tags"] = derive_tags(kind, row)
    return out


def parse_match(value: str | None) -> str:
    text = (value or "all").strip().lower() or "all"
    if text not in MATCH_MODES:
        raise FolioError("match must be all or any")
    return text


def tags_match(held: list[str], wanted: list[str], match: str = "all") -> bool:
    if not wanted:
        return True
    have = {tag_key(tag) for tag in held}
    need = [tag_key(tag) for tag in wanted]
    if match == "any":
        return any(tag in have for tag in need)
    return all(tag in have for tag in need)


def tags_in_use(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    counts: dict[str, dict[str, Any]] = {}
    for row in rows:
        seen: set[str] = set()
        for tag in row.get("tags") or []:
            key = tag_key(str(tag))
            if not key or key in seen:
                continue
            seen.add(key)
            current = counts.get(key)
            if current is None:
                counts[key] = {"tag": str(tag), "count": 1}
            else:
                current["count"] += 1
    return sorted(counts.values(), key=lambda item: (-int(item["count"]), str(item["tag"]).casefold()))


def category_from_tags(tags: list[str], given: str = "", existing: str = "") -> str:
    given_text = clip(given, field="category", limit=40) if given else ""
    if given_text:
        slug = given_text.lower().replace("-", "_").replace(" ", "_")
        return slug
    for tag in tags:
        slug = tag_key(tag).replace(" ", "_")
        if slug in ASSET_CATEGORIES:
            return slug
        if tag_key(tag) == "property":
            return "property"
    if existing:
        return existing
    if tags:
        return tag_key(tags[0]).replace(" ", "_")[:40]
    return existing or "asset"


def legacy_wanted_tags(*, tags: Any = "", category: str = "") -> list[str]:
    wanted = parse_tags(tags) if tags not in (None, "") else []
    if category:
        mapped = category_tag(category)
        if mapped and tag_key(mapped) not in {tag_key(tag) for tag in wanted}:
            wanted.append(mapped)
    return wanted
