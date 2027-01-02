"""Light list descriptors. Full records stay on get_* and get_by_ref."""

from __future__ import annotations

from datetime import date
from typing import Any

from foliosteward_mcp.refs import KIND_TABLE, TABLE_KIND, format_ref, stamp

# Fields a navigation list may carry. Heavy content stays off this set.
_LIGHT: dict[str, tuple[str, ...]] = {
    "offices": ("id", "name", "short", "place", "your_roles"),
    "estates": ("id", "office_id", "name"),
    "properties": (
        "id", "office_id", "name", "tags", "image_ref", "display_photo_document_id",
        "town", "acreage", "estimated_value_usd", "assessed_total", "your_roles",
    ),
    "zones": ("id", "office_id", "property_id", "name"),
    "assets": (
        "id", "office_id", "name", "tags", "category", "image_ref",
        "estimated_value_usd", "purchased_on", "purchase_price_usd", "seller_name", "your_roles",
    ),
    "staff": ("id", "office_id", "name", "role", "status", "your_roles"),
    "tasks": (
        "id", "office_id", "title", "status", "priority", "subject_ref", "subject", "assignee_ref", "assignee",
        "crew", "estimated_hours", "due", "completed_on", "sop_id", "your_roles",
    ),
    "vendors": ("id", "office_id", "name", "category", "your_roles"),
    "rolodex": ("id", "office_id", "name", "category", "role", "your_roles"),
    "people": (
        "id", "office_id", "name", "role", "teams", "category", "rolodex_id", "staff_id",
        "npub", "nip05", "email", "phone", "display_photo_document_id", "location",
    ),
    "governance": ("id", "office_id", "name", "role", "your_roles"),
    "decisions": (
        "id", "office_id", "title", "status", "urgency", "due", "requested_at", "requested_by",
        "decider_id", "decider_npub", "your_roles",
    ),
    "valuations": (
        "id", "office_id", "subject_ref", "kind", "value_usd", "low_usd", "high_usd", "source", "as_of",
        "condition", "usage_reading", "usage_unit", "comparables", "your_roles",
    ),
    "stakeholders": ("id", "office_id", "subject_ref", "name", "role", "your_roles"),
    "bookings": (
        "id", "office_id", "subject_ref", "status", "starts_on", "ends_on",
        "holder_name", "holder_person_id", "booked_for_npub", "timezone", "zone_ids", "rooms", "guests",
        "co_holder_ids", "co_holders", "booking_kind", "your_roles",
    ),
    "sops": (
        "id", "office_id", "title", "category", "cadence", "next_due", "last_completed_at", "assignee",
        "subject_ref", "zone", "written", "archived", "your_roles",
    ),
    "budgets": ("id", "office_id", "category", "fiscal_year", "amount_usd", "your_roles"),
    "expenses": ("id", "office_id", "category", "status", "amount_usd", "your_roles"),
    "documents": (
        "id", "office_id", "title", "filename", "category", "subject_ref",
        "expires_at", "display_photo", "folder_path", "mime_type", "file_url", "sha256",
        "visibility", "allowed_npubs", "signature_status", "verified_count", "cited_by", "your_roles",
    ),
    "service_records": (
        "id", "office_id", "subject_ref", "title", "serviced_on", "vendor_id", "vendor_name", "reference",
        "billing", "total_usd", "usage_reading", "usage_unit", "document_id", "your_roles",
    ),
    "policies": (
        "id", "office_id", "policy_number", "coverage", "carrier", "named_insured", "effective_on", "expires_on",
        "premium_usd", "covers", "vendor_id", "vendor_name", "document_id", "your_roles",
    ),
    "commissions": (
        "id", "office_id", "task_id", "title", "status", "created_on", "due", "people", "invited",
        "subject_ref", "subject", "href", "named_here", "your_roles",
    ),
    "playbooks": ("id", "title", "summary", "uri"),
    "obligations": (
        "id", "title", "jurisdiction_code", "obligation_type",
        "as_of", "review", "verified", "source_url", "source_title",
    ),
}

_HEADLINE: dict[str, tuple[str, ...]] = {
    "properties": ("estimated_value_usd", "assessed_total", "acreage"),
    "assets": ("estimated_value_usd",),
    "tasks": ("status",),
    "sops": ("next_due",),
    "budgets": ("amount_usd",),
    "expenses": ("amount_usd",),
    "valuations": ("value_usd",),
    "service_records": ("serviced_on",),
    "policies": ("expires_on",),
}


def _kind_name(kind: str) -> str:
    return TABLE_KIND.get(kind, kind) if kind != "people" else "person"


def _iso_day(value: Any) -> str:
    text = str(value or "").strip()[:10]
    if len(text) != 10:
        return ""
    try:
        date.fromisoformat(text)
    except ValueError:
        return ""
    return text


def asset_renewal_day(row: dict[str, Any]) -> str:
    """Renewal day already stored on an asset, using the insurance-schedule keys."""
    found: dict[str, str] = {}
    for entry in row.get("custom_fields") or []:
        if isinstance(entry, dict):
            key = str(entry.get("key") or "").strip().lower()
            if key:
                found[key] = str(entry.get("value") or "").strip()
    payload = row.get("payload")
    if isinstance(payload, dict):
        for key, value in payload.items():
            found.setdefault(str(key).strip().lower(), "" if value is None else str(value).strip())
    return _iso_day(found.get("renewal") or found.get("renewal_date") or row.get("renewal") or "")


def light_row(kind: str, row: dict[str, Any]) -> dict[str, Any]:
    """One navigation descriptor: id, ref, name, tags, photo, one headline."""
    allowed = _LIGHT.get(kind, ("id", "office_id", "name", "title"))
    out = {key: row[key] for key in allowed if key in row and row[key] not in (None, "")}
    if "id" not in out and row.get("id"):
        out["id"] = row["id"]
    if "name" not in out:
        out["name"] = row.get("name") or row.get("title") or row.get("filename") or row.get("policy_number") or ""
    if kind == "bookings" and row.get("kind"):
        out["booking_kind"] = row["kind"]  # kind itself names the record
    office_id = str(row.get("office_id") or (row.get("id") if kind == "offices" else "") or "")
    record_id = str(row.get("id") or "")
    stamped = {} if kind == "people" else stamp(kind, {**row, "office_id": office_id, "id": record_id})
    if kind == "people":
        # A team seat alone is a person with no record of their own, so there is no ref to give.
        for held, name in (("rolodex_id", "person"), ("staff_id", "staff")):
            if row.get(held):
                out["ref"] = format_ref(name, office_id, str(row[held]))
                break
    elif stamped.get("ref"):
        out["ref"] = stamped["ref"]
    elif office_id and record_id and kind not in {"playbooks", "obligations"}:
        kind_name = _kind_name(kind)
        if kind_name in KIND_TABLE:
            out["ref"] = format_ref(kind_name, office_id, "" if kind == "offices" else record_id)
    out["kind"] = _kind_name(kind) if kind != "people" else "person"
    for key in _HEADLINE.get(kind, ()):
        if row.get(key) not in (None, ""):
            out["headline"] = row[key]
            break
    if kind == "properties" and "tags" not in out:
        out["tags"] = row.get("tags") or ["Property"]
    if kind == "properties":
        # The point itself stays on the get, so a list says whether there is one.
        out["located"] = bool(row.get("location"))
    if kind == "assets":
        renewal = asset_renewal_day(row)
        if renewal:
            out["renewal"] = renewal
    return out


def light_page(kind: str, page: dict[str, Any]) -> dict[str, Any]:
    """Replace full rows with light descriptors and add MCP cursor fields."""
    out = dict(page)
    rows = [light_row(kind, row) for row in page.get("rows") or [] if isinstance(row, dict)]
    out["rows"] = rows
    skip = int(page.get("offset") or 0)
    total = int(page.get("total") or len(rows))
    nxt = skip + len(rows)
    cursor = str(nxt) if nxt < total else ""
    out["cursor"] = cursor
    out["nextCursor"] = cursor
    return out
