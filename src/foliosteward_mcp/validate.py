"""Boundary checks. Every tool argument is treated as adversarial."""

from __future__ import annotations

import json
import re
from datetime import date, datetime
from typing import Any

from foliosteward_mcp.errors import FolioError

NPUB = re.compile(r"^npub1[0-9a-z]{20,}$")
NIP05 = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
ID = re.compile(r"^[A-Za-z0-9._:-]{1,80}$")

MAX_PAGE = 100
DEFAULT_PAGE = 20
MAX_TEXT = 500
MAX_NOTE = 2000
MAX_FIELDS = 40

ROLODEX_CATEGORIES = (
    "accountant",
    "lawyer",
    "bank",
    "family_poa",
    "decision_maker",
    "clergy",
    "vendor",
    "owner",
    "family",
)
ASSET_CATEGORIES = (
    "house",
    "yacht",
    "plane",
    "auto",
    "golf",
    "falconry",
    "fine_art",
    "boat",
    "real_estate",
)
VALUATION_KINDS = ("retail_comp", "market_estimate", "appraisal", "assessed", "purchase", "insured")
ASSET_CONDITIONS = ("excellent", "very_good", "good", "fair", "poor")
USAGE_UNITS = ("miles", "km", "hours")
SERVICE_ITEM_KINDS = ("maintenance", "repair", "diagnosis", "inspection", "other")
SERVICE_OUTCOMES = ("done", "declined", "not_stated")
SERVICE_BILLING = ("estimate", "pre_invoice", "invoiced", "paid", "no_charge", "not_stated")
POLICY_COVERAGES = (
    "physical_damage", "liability", "auto", "homeowners", "umbrella", "flood", "marine", "aviation",
    "fine_art", "other",
)
STAKEHOLDER_ROLES = ("owner", "co_owner", "investor", "prospective_buyer", "lender", "manager")
STAKEHOLDER_STATUSES = ("active", "in_talks", "offer_made", "former")
BOOKING_KINDS = ("family_stay", "guest", "maintenance_hold", "charter", "blackout")
BOOKING_STATUSES = ("requested", "confirmed", "canceled")
ISO_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
ISO_WHEN = re.compile(
    r"^\d{4}-\d{2}-\d{2}"
    r"(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?(?:Z|[+-]\d{2}:\d{2})?)?$"
)
DECISION_STATUSES = ("pending", "approved", "declined", "deferred", "withdrawn")
STAFF_STATUSES = ("available", "dispatched", "off_duty")
DISPATCH_STATUSES = ("queued", "dispatched", "in_progress", "done")
WORK_STATUSES = ("open", "booked", "waiting", "done")
PRIORITIES = ("high", "medium", "low")
SOP_CATEGORIES = (
    "maintenance",
    "housekeeping",
    "storm_readiness",
    "seasonal",
    "vendor_protocol",
    "general",
)
SOP_CADENCES = ("monthly", "quarterly", "annual", "seasonal", "on_demand")
BUDGET_CATEGORIES = (
    "grounds_landscaping",
    "preventive_maintenance",
    "household_operations",
    "insurance_taxes",
    "capital_projects",
    "utilities",
)
EXPENSE_STATUSES = ("planned", "pending", "paid")
DOCUMENT_CATEGORIES = (
    "deed",
    "title",
    "survey",
    "insurance",
    "coi",
    "w9",
    "nda",
    "appraisal",
    "receipt",
    "invoice",
    "warranty",
    "manual",
    "photo",
    "tax",
    "other",
)
VAULT_METHODS = ("PUT", "GET", "DELETE")
SLUG = re.compile(r"^[a-z][a-z0-9_]{0,40}$")
SHA256 = re.compile(r"^[a-f0-9]{64}$")
FILE_URL = re.compile(r"^https?://[^\s]{1,500}$", re.IGNORECASE)


def require_npub(value: str, *, field: str = "npub") -> str:
    text = (value or "").strip()
    if not NPUB.match(text):
        raise FolioError(f"{field} must be a Nostr npub")
    return text


def optional_npub(value: str | None, *, field: str = "npub") -> str:
    text = (value or "").strip()
    if not text:
        return ""
    if "@" in text:
        try:
            from tollbooth.nip05 import Nip05ResolutionError, looks_like_nip05, resolve_nip05
        except ImportError as exc:
            raise FolioError(f"{field} must be a Nostr npub or a NIP-05 address") from exc
        if not looks_like_nip05(text):
            raise FolioError(f"{field} must be a Nostr npub or a NIP-05 address")
        try:
            text = resolve_nip05(text)
        except Nip05ResolutionError as exc:
            raise FolioError(f"{field} could not be resolved from that NIP-05 address") from exc
    return require_npub(text, field=field)


def optional_nip05(value: str | None) -> str:
    text = (value or "").strip()
    if not text:
        return ""
    if not NIP05.match(text) or len(text) > 200:
        raise FolioError("nip05 must look like name@domain")
    return text


def require_id(value: str, *, field: str = "id") -> str:
    text = (value or "").strip()
    if not ID.match(text):
        raise FolioError(f"{field} is missing or malformed")
    return text


def optional_id(value: str | None, *, field: str = "id") -> str:
    text = (value or "").strip()
    if not text:
        return ""
    return require_id(text, field=field)


def clip(value: str | None, *, field: str, limit: int = MAX_TEXT, required: bool = False) -> str:
    if value is None:
        text = ""
    elif not isinstance(value, str):
        raise FolioError(f"{field} must be a string")
    else:
        text = value.strip()
    if required and not text:
        raise FolioError(f"{field} is required")
    if len(text) > limit:
        raise FolioError(f"{field} must be at most {limit} characters")
    return text


def page_bounds(limit: int, offset: int) -> tuple[int, int]:
    try:
        size = int(limit)
        skip = int(offset)
    except (TypeError, ValueError) as exc:
        raise FolioError("limit and offset must be integers") from exc
    if size < 1 or size > MAX_PAGE:
        raise FolioError(f"limit must be between 1 and {MAX_PAGE}")
    if skip < 0:
        raise FolioError("offset must be 0 or greater")
    return size, skip


def page_cursor(limit: int, offset: int = 0, cursor: str = "") -> tuple[int, int]:
    """Honor limit with offset, or with cursor as the next offset."""
    skip = offset
    text = (cursor or "").strip()
    if text:
        try:
            skip = int(text)
        except (TypeError, ValueError) as exc:
            raise FolioError("cursor must be an integer offset") from exc
    return page_bounds(limit, skip)


def require_slug(value: str, *, field: str, allowed: tuple[str, ...] = ()) -> str:
    text = (value or "").strip().lower().replace("-", "_").replace(" ", "_")
    if allowed and text in allowed:
        return text
    if not SLUG.match(text):
        if allowed:
            raise FolioError(f"{field} must be one of {', '.join(allowed)}, or a clean slug")
        raise FolioError(f"{field} must be a clean slug")
    return text


def require_iso_date(value: str | None, *, field: str, required: bool = True) -> str:
    text = clip(value, field=field, limit=10, required=required)
    if not text:
        return ""
    if not ISO_DATE.match(text):
        raise FolioError(f"{field} must be an ISO date YYYY-MM-DD")
    try:
        date.fromisoformat(text)
    except ValueError as exc:
        raise FolioError(f"{field} must be an ISO date YYYY-MM-DD") from exc
    return text


def require_when(value: str | None, *, field: str) -> str:
    text = clip(value, field=field, limit=40, required=True)
    if not ISO_WHEN.match(text):
        raise FolioError(f"{field} must be an ISO date or timestamp")
    try:
        if len(text) == 10:
            date.fromisoformat(text)
        else:
            datetime.fromisoformat(text.replace("Z", "+00:00").replace(" ", "T"))
    except ValueError as exc:
        raise FolioError(f"{field} must be an ISO date or timestamp") from exc
    return text


def when_key(value: str) -> str:
    text = (value or "").strip().replace(" ", "T")
    if len(text) == 10:
        return f"{text}T00:00:00"
    return text.replace("Z", "+00:00")


def one_of(value: str, allowed: tuple[str, ...], *, field: str) -> str:
    text = (value or "").strip().lower().replace("-", "_").replace(" ", "_")
    if text not in allowed:
        raise FolioError(f"{field} must be one of {', '.join(allowed)}")
    return text


def custom_fields(raw: Any) -> list[dict[str, str]]:
    if raw in (None, "", []):
        return []
    if isinstance(raw, str):
        try:
            raw = json.loads(raw)
        except json.JSONDecodeError as exc:
            raise FolioError("custom_fields must be a JSON object or list") from exc
    pairs: list[dict[str, str]] = []
    if isinstance(raw, dict):
        items = raw.items()
    elif isinstance(raw, list):
        items = []
        for entry in raw:
            if not isinstance(entry, dict):
                raise FolioError("custom_fields entries must be objects")
            items.append((entry.get("key"), entry.get("value")))
    else:
        raise FolioError("custom_fields must be a JSON object or list")
    for key, value in items:
        k = clip(str(key or ""), field="custom field key", limit=80)
        v = clip(str(value or ""), field="custom field value", limit=200)
        if k or v:
            pairs.append({"key": k, "value": v})
    if len(pairs) > MAX_FIELDS:
        raise FolioError(f"custom_fields may hold at most {MAX_FIELDS} pairs")
    return pairs


def options_list(raw: Any) -> list[str]:
    if raw in (None, ""):
        return ["Approve", "Decline", "Defer"]
    if isinstance(raw, str):
        try:
            parsed = json.loads(raw)
        except json.JSONDecodeError:
            parsed = [part.strip() for part in raw.split(",") if part.strip()]
        raw = parsed
    if not isinstance(raw, list) or not raw:
        raise FolioError("options must be a non-empty list")
    out = [clip(str(item), field="option", limit=80, required=True) for item in raw]
    if len(out) > 12:
        raise FolioError("options may hold at most 12 choices")
    return out
