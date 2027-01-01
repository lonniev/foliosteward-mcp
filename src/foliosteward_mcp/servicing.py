"""Work a shop or craftsman did on a property or asset, as its paperwork states it."""

from __future__ import annotations

import json
from typing import Any

from foliosteward_mcp.domain import _all_kind_rows, _office, _record_number, require_subject
from foliosteward_mcp.errors import FolioError, NotFound
from foliosteward_mcp.refs import parse_ref
from foliosteward_mcp.store import FolioStore, new_id
from foliosteward_mcp.validate import (
    SERVICE_BILLING,
    SERVICE_ITEM_KINDS,
    SERVICE_OUTCOMES,
    USAGE_UNITS,
    clip,
    one_of,
    optional_id,
    page_cursor,
    require_iso_date,
    require_npub,
)

MAX_ITEMS = 40


def service_items(raw: Any) -> list[dict[str, Any]]:
    """The printed job lines. An amount the page does not print stays null, never zero."""
    if isinstance(raw, str):
        try:
            raw = json.loads(raw) if raw.strip() else []
        except json.JSONDecodeError as exc:
            raise FolioError("items must be a JSON list of job lines") from exc
    if not isinstance(raw, list) or any(not isinstance(item, dict) for item in raw):
        raise FolioError("items must be a list of job lines, each with a title")
    if len(raw) > MAX_ITEMS:
        raise FolioError(f"items may hold at most {MAX_ITEMS} job lines")
    found = []
    for item in raw:
        unknown = set(item) - {"title", "kind", "outcome", "details", "amount_usd"}
        if unknown:
            raise FolioError(f"items do not take {', '.join(sorted(map(str, unknown)))}")
        amount = item.get("amount_usd")
        found.append({
            "title": clip(item.get("title"), field="item title", limit=200, required=True),
            "kind": one_of(str(item.get("kind") or "other"), SERVICE_ITEM_KINDS, field="item kind"),
            "outcome": one_of(str(item.get("outcome") or "not_stated"), SERVICE_OUTCOMES, field="item outcome"),
            "details": clip(item.get("details"), field="item details", limit=1000),
            "amount_usd": None if amount in (None, "") else _record_number(amount, field="item amount_usd"),
        })
    return found


async def _linked(store: FolioStore, steward: str, kind: str, row_id: str, office_id: str, *, field: str) -> dict[str, Any]:
    try:
        row = await store.get_row(kind, steward, row_id)
    except NotFound as exc:
        raise FolioError(f"{field} does not name a record in this office") from exc
    if str(row.get("office_id") or "") != office_id:
        raise FolioError(f"{field} does not name a record in this office")
    return row


async def save_service_record(store: FolioStore, steward: str, **fields: Any) -> dict[str, Any]:
    """Create or update a service record. On an update, a field left out keeps what is stored."""
    office = await _office(store, steward, str(fields.get("office_id") or ""))
    given_id = optional_id(fields.get("service_id"), field="service_id")
    existing = await _linked(store, steward, "service_records", given_id, office["id"], field="service_id") if given_id else {}

    def pick(key: str) -> Any:
        value = fields.get(key)
        return existing.get(key) if value in (None, "") else value

    subject_ref = clip(pick("subject_ref"), field="subject_ref", required=True, limit=200)
    await require_subject(store, steward, office["id"], subject_ref)
    subject_ref = parse_ref(subject_ref)["ref"]

    vendor_id = optional_id(pick("vendor_id"), field="vendor_id")
    vendor = await _linked(store, steward, "vendors", vendor_id, office["id"], field="vendor_id") if vendor_id else {}
    document_id = optional_id(pick("document_id"), field="document_id")
    if document_id:
        await _linked(store, steward, "documents", document_id, office["id"], field="document_id")

    reading = pick("usage_reading")
    unit = str(pick("usage_unit") or "").strip().lower()
    if (reading is None) != (not unit):
        raise FolioError("Give usage_reading and usage_unit together")
    total = pick("total_usd")
    billing = str(pick("billing") or "not_stated")
    items = fields.get("items")
    row = {
        "id": given_id or new_id("svc"),
        "office_id": office["id"],
        "subject_ref": subject_ref,
        "title": clip(pick("title"), field="title", limit=200, required=True),
        "serviced_on": require_iso_date(pick("serviced_on"), field="serviced_on"),
        "vendor_id": vendor_id,
        "vendor_name": str(vendor.get("name") or ""),
        "reference": clip(pick("reference"), field="reference", limit=80),
        "billing": one_of(billing, SERVICE_BILLING, field="billing"),
        "total_usd": None if total is None else _record_number(total, field="total_usd"),
        "usage_reading": None if reading is None else _record_number(reading, field="usage_reading"),
        "usage_unit": one_of(unit, USAGE_UNITS, field="usage_unit") if unit else "",
        "items": list(existing.get("items") or []) if items in (None, "") else service_items(items),
        "document_id": document_id,
        "notes": clip(pick("notes"), field="notes", limit=2000),
    }
    if row["reference"] and vendor_id:
        for other in await _all_kind_rows(store, "service_records", steward, office_id=office["id"], filters={"reference": row["reference"]}):
            if other["id"] != row["id"] and other.get("vendor_id") == vendor_id:
                raise FolioError(f"{other['id']} already holds this vendor's {row['reference']}. Pass it as service_id to update it.")
    return {"success": True, "service_record": await store.upsert("service_records", steward, row)}


async def list_service_records(
    store: FolioStore, steward: str, *, office_id: str = "all", subject_ref: str = "", vendor_id: str = "",
    limit: int = 20, offset: int = 0, cursor: str = "",
) -> dict[str, Any]:
    """Service history, latest service first."""
    steward = require_npub(steward)
    size, skip = page_cursor(limit, offset, cursor)
    filters = {
        "subject_ref": parse_ref(subject_ref)["ref"] if subject_ref else "",
        "vendor_id": optional_id(vendor_id, field="vendor_id"),
    }
    rows = await _all_kind_rows(
        store, "service_records", steward, office_id="" if office_id == "all" else office_id,
        filters={key: value for key, value in filters.items() if value},
    )
    rows.sort(key=lambda row: (str(row.get("serviced_on") or ""), str(row.get("id") or "")), reverse=True)
    page = rows[skip : skip + size]
    nxt = skip + len(page)
    return {
        "success": True, "total": len(rows), "limit": size, "offset": skip,
        "cursor": str(nxt) if nxt < len(rows) else "", "rows": page,
    }


async def delete_service_record(store: FolioStore, steward: str, service_id: str) -> dict[str, Any]:
    """Delete a service record. Its vendor and its Vault document stay."""
    row = await store.get_row("service_records", steward, service_id)
    return {"success": await store.delete("service_records", steward, row["id"]), "service_id": row["id"]}
