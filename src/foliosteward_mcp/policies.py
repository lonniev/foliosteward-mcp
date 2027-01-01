"""An insurance policy as its declarations page states it, and what it covers."""

from __future__ import annotations

import json
from datetime import date, timedelta
from typing import Any

from foliosteward_mcp.domain import _all_kind_rows, _linked, _office, _record_number, _today, require_subject
from foliosteward_mcp.errors import FolioError
from foliosteward_mcp.refs import parse_ref
from foliosteward_mcp.store import FolioStore, new_id
from foliosteward_mcp.validate import (
    POLICY_COVERAGES,
    clip,
    one_of,
    optional_id,
    page_cursor,
    require_iso_date,
    require_npub,
)

MAX_LINES = 60
AMOUNTS = ("premium_usd", "deductible_usd", "limit_usd")


def _lines(raw: Any, *, field: str, allowed: set[str]) -> list[dict[str, Any]]:
    if isinstance(raw, str):
        try:
            raw = json.loads(raw) if raw.strip() else []
        except json.JSONDecodeError as exc:
            raise FolioError(f"{field} must be a JSON list") from exc
    if not isinstance(raw, list) or any(not isinstance(item, dict) for item in raw):
        raise FolioError(f"{field} must be a list of objects with {', '.join(sorted(allowed))}")
    if len(raw) > MAX_LINES:
        raise FolioError(f"{field} may hold at most {MAX_LINES} lines")
    for item in raw:
        unknown = set(item) - allowed
        if unknown:
            raise FolioError(f"{field} do not take {', '.join(sorted(map(str, unknown)))}")
    return raw


def _amount(value: Any, *, field: str) -> float | None:
    """An amount the page does not print stays null, never zero."""
    return None if value in (None, "") else _record_number(value, field=field)


def covered(raw: Any) -> list[dict[str, Any]] | None:
    """What the caller says a policy covers, or None when they leave it as it is."""
    return _lines(raw, field="covers", allowed={"subject_ref", "label", "limit_usd"}) if raw else None


async def _covered(store: FolioStore, steward: str, office_id: str, raw: Any) -> list[dict[str, Any]]:
    found = []
    for item in _lines(raw, field="covers", allowed={"subject_ref", "label", "limit_usd"}):
        subject_ref = clip(item.get("subject_ref"), field="covers subject_ref", limit=200, required=True)
        await require_subject(store, steward, office_id, subject_ref)
        found.append({
            "subject_ref": parse_ref(subject_ref)["ref"],
            "label": clip(item.get("label"), field="covers label", limit=200),
            "limit_usd": _amount(item.get("limit_usd"), field="covers limit_usd"),
        })
    if not found:
        raise FolioError("covers must name at least one property or asset")
    return found


def _other_limits(raw: Any) -> list[dict[str, Any]]:
    return [
        {
            "label": clip(item.get("label"), field="other_limits label", limit=120, required=True),
            "amount_usd": _amount(item.get("amount_usd"), field="other_limits amount_usd"),
        }
        for item in _lines(raw, field="other_limits", allowed={"label", "amount_usd"})
    ]


async def save_policy(store: FolioStore, steward: str, **fields: Any) -> dict[str, Any]:
    """Create or update one term of a policy. On an update, a field left out keeps what is stored."""
    office = await _office(store, steward, str(fields.get("office_id") or ""))
    given_id = optional_id(fields.get("policy_id"), field="policy_id")
    existing = await _linked(store, steward, "policies", given_id, office["id"], field="policy_id") if given_id else {}

    def pick(key: str) -> Any:
        value = fields.get(key)
        return existing.get(key) if value in (None, "") else value

    vendor_id = optional_id(pick("vendor_id"), field="vendor_id")
    vendor = await _linked(store, steward, "vendors", vendor_id, office["id"], field="vendor_id") if vendor_id else {}
    document_id = optional_id(pick("document_id"), field="document_id")
    if document_id:
        await _linked(store, steward, "documents", document_id, office["id"], field="document_id")
    covers, others = fields.get("covers"), fields.get("other_limits")
    row = {
        "id": given_id or new_id("pol"),
        "office_id": office["id"],
        "policy_number": clip(pick("policy_number"), field="policy_number", limit=80, required=True),
        "coverage": one_of(str(pick("coverage") or "other"), POLICY_COVERAGES, field="coverage"),
        "carrier": clip(pick("carrier"), field="carrier", limit=200, required=True),
        "named_insured": clip(pick("named_insured"), field="named_insured", limit=200),
        "effective_on": require_iso_date(pick("effective_on"), field="effective_on"),
        "expires_on": require_iso_date(pick("expires_on"), field="expires_on"),
        **{key: _amount(pick(key), field=key) for key in AMOUNTS},
        "other_limits": list(existing.get("other_limits") or []) if others in (None, "") else _other_limits(others),
        "covers": list(existing.get("covers") or []) if existing and covers in (None, "")
        else await _covered(store, steward, office["id"], covers or []),
        "exclusions": clip(pick("exclusions"), field="exclusions", limit=1000),
        "vendor_id": vendor_id,
        "vendor_name": str(vendor.get("name") or ""),
        "document_id": document_id,
        "notes": clip(pick("notes"), field="notes", limit=2000),
    }
    if row["expires_on"] <= row["effective_on"]:
        raise FolioError("expires_on must be after effective_on")
    for other in await _all_kind_rows(store, "policies", steward, office_id=office["id"], filters={"policy_number": row["policy_number"]}):
        if other["id"] != row["id"] and other.get("carrier") == row["carrier"] and other.get("effective_on") == row["effective_on"]:
            raise FolioError(f"{other['id']} already holds this term of {row['policy_number']}. Pass it as policy_id to update it.")
    return {"success": True, "policy": await store.upsert("policies", steward, row)}


def covers_subject(policy: dict[str, Any], subject_ref: str) -> bool:
    return any(item.get("subject_ref") == subject_ref for item in policy.get("covers") or [])


async def list_policies(
    store: FolioStore, steward: str, *, office_id: str = "all", subject_ref: str = "",
    expiring_within_days: int = 0, include_expired: bool = False,
    limit: int = 20, offset: int = 0, cursor: str = "",
) -> dict[str, Any]:
    """Policies, soonest to expire first. A term that has run out is left out unless asked for.

    Cover ends as expires_on begins, so a policy is not in force on that day.
    """
    steward = require_npub(steward)
    size, skip = page_cursor(limit, offset, cursor)
    wanted = parse_ref(subject_ref)["ref"] if subject_ref else ""
    today = _today()
    horizon = (date.fromisoformat(today) + timedelta(days=expiring_within_days)).isoformat() if expiring_within_days > 0 else ""
    rows = [
        row for row in await _all_kind_rows(store, "policies", steward, office_id="" if office_id == "all" else office_id)
        if (include_expired or str(row.get("expires_on") or "") > today)
        and (not horizon or str(row.get("expires_on") or "") <= horizon)
        and (not wanted or covers_subject(row, wanted))
    ]
    rows.sort(key=lambda row: (str(row.get("expires_on") or ""), str(row.get("id") or "")))
    page = rows[skip : skip + size]
    nxt = skip + len(page)
    return {
        "success": True, "total": len(rows), "limit": size, "offset": skip,
        "cursor": str(nxt) if nxt < len(rows) else "", "rows": page,
    }


async def delete_policy(store: FolioStore, steward: str, policy_id: str) -> dict[str, Any]:
    """Delete one term of a policy. What it covered and its Vault document stay."""
    row = await store.get_row("policies", steward, policy_id)
    return {"success": await store.delete("policies", steward, row["id"]), "policy_id": row["id"]}
