"""Household manuals and recurring preventive maintenance."""

from __future__ import annotations

import calendar
import json
from datetime import UTC, date, datetime
from typing import Any

from foliosteward_mcp.domain import _all_kind_rows, save_work_order
from foliosteward_mcp.errors import FolioError, NotFound
from foliosteward_mcp.refs import format_ref, parse_ref
from foliosteward_mcp.store import FolioStore, new_id, now_iso
from foliosteward_mcp.validate import (
    SOP_CADENCES,
    SOP_CATEGORIES,
    clip,
    one_of,
    optional_id,
    page_cursor,
    require_id,
    require_iso_date,
    require_npub,
)

SOP_SUBJECT_KINDS = ("property", "zone", "asset")
CADENCE_MONTHS = {
    "monthly": 1,
    "quarterly": 3,
    "annual": 12,
    "seasonal": 3,
}


def _today() -> str:
    return datetime.now(UTC).date().isoformat()


def add_months(iso_day: str, months: int) -> str:
    start = date.fromisoformat(iso_day)
    month_index = start.month - 1 + months
    year = start.year + month_index // 12
    month = month_index % 12 + 1
    day = min(start.day, calendar.monthrange(year, month)[1])
    return date(year, month, day).isoformat()


def advance_due(cadence: str, current_due: str, *, completed_on: str) -> str:
    if cadence == "on_demand":
        return ""
    months = CADENCE_MONTHS.get(cadence)
    if not months:
        raise FolioError(f"cadence must be one of {', '.join(SOP_CADENCES)}")
    base = current_due or completed_on
    nxt = add_months(base, months)
    while nxt <= completed_on:
        nxt = add_months(nxt, months)
    return nxt


def parse_steps(raw: Any) -> list[str]:
    if raw in (None, ""):
        return []
    if isinstance(raw, str):
        text = raw.strip()
        if not text:
            return []
        if text.startswith("["):
            try:
                raw = json.loads(text)
            except json.JSONDecodeError as exc:
                raise FolioError("steps must be a JSON list of checklist items") from exc
        else:
            raw = [line.strip() for line in text.splitlines() if line.strip()]
    if not isinstance(raw, list):
        raise FolioError("steps must be a JSON list of checklist items")
    steps = [clip(str(item), field="step", limit=300, required=True) for item in raw]
    if len(steps) > 40:
        raise FolioError("steps may hold at most 40 checklist items")
    return steps


async def require_sop_subject(store: FolioStore, steward: str, office_id: str, subject_ref: str) -> dict[str, str]:
    office_id = require_id(office_id, field="office_id")
    parsed = parse_ref(subject_ref)
    if parsed["kind"] not in SOP_SUBJECT_KINDS:
        raise FolioError("subject_ref must point to a property, zone, or asset")
    if parsed["office_id"] != office_id:
        raise FolioError("subject_ref must belong to this office")
    try:
        row = await store.get_row(parsed["table"], steward, parsed["id"])
    except NotFound as exc:
        raise FolioError("subject_ref does not name a property, zone, or asset in this office") from exc
    if str(row.get("office_id") or "") != office_id:
        raise FolioError("subject_ref does not name a property, zone, or asset in this office")
    return parsed


def _archived(row: dict[str, Any]) -> bool:
    value = row.get("archived")
    if isinstance(value, bool):
        return value
    return str(value or "").strip().lower() in {"1", "true", "yes"}


async def list_sops(
    store: FolioStore,
    steward: str,
    *,
    office_id: str = "all",
    subject_ref: str = "",
    category: str = "",
    due_before: str = "",
    include_archived: bool = False,
    limit: int = 20,
    offset: int = 0,
    cursor: str = "",
) -> dict[str, Any]:
    steward = require_npub(steward)
    size, skip = page_cursor(limit, offset, cursor)
    if office_id and office_id != "all":
        await store.get_row("offices", steward, require_id(office_id, field="office_id"))
    if subject_ref and office_id and office_id != "all":
        await require_sop_subject(store, steward, office_id, subject_ref)
    if category:
        category = one_of(category, SOP_CATEGORIES, field="category")
    if due_before:
        due_before = require_iso_date(due_before, field="due_before")
    rows = await _all_kind_rows(store, "sops", steward, office_id="" if office_id == "all" else office_id)
    kept: list[dict[str, Any]] = []
    for row in rows:
        if not include_archived and _archived(row):
            continue
        if subject_ref and str(row.get("subject_ref") or "") != parse_ref(subject_ref)["ref"]:
            continue
        if category and str(row.get("category") or "") != category:
            continue
        due = str(row.get("next_due") or "")
        if due_before and (not due or due > due_before):
            continue
        kept.append(row)
    kept.sort(key=lambda item: (str(item.get("next_due") or "9999-99-99"), str(item.get("title") or ""), str(item.get("id") or "")))
    page = kept[skip : skip + size]
    nxt = skip + len(page)
    return {
        "success": True,
        "total": len(kept),
        "limit": size,
        "offset": skip,
        "cursor": str(nxt) if nxt < len(kept) else "",
        "rows": page,
    }


async def save_sop(store: FolioStore, steward: str, **fields: Any) -> dict[str, Any]:
    office_id = require_id(str(fields.get("office_id") or ""), field="office_id")
    await store.get_row("offices", steward, office_id)
    sop_id = optional_id(fields.get("sop_id") or fields.get("id"), field="sop_id") or new_id("sop")
    existing: dict[str, Any] = {}
    try:
        existing = await store.get_row("sops", steward, sop_id)
    except NotFound:
        existing = {}
    subject_ref = clip(
        fields.get("subject_ref") if fields.get("subject_ref") not in (None, "") else existing.get("subject_ref"),
        field="subject_ref",
        required=True,
        limit=200,
    )
    parsed = await require_sop_subject(store, steward, office_id, subject_ref)
    zone = clip(fields.get("zone") if fields.get("zone") not in (None,) else existing.get("zone") or "", field="zone")
    if parsed["kind"] == "zone" and not zone:
        zone_row = await store.get_row("zones", steward, parsed["id"])
        zone = str(zone_row.get("name") or "")
    archived = fields.get("archived")
    if archived in (None, ""):
        archived_flag = _archived(existing) if existing else False
    elif isinstance(archived, bool):
        archived_flag = archived
    else:
        archived_flag = str(archived).strip().lower() in {"1", "true", "yes"}
    steps_raw = fields.get("steps") if fields.get("steps") not in (None, "") else existing.get("steps") or []
    row = {
        "id": sop_id,
        "office_id": office_id,
        "subject_ref": parsed["ref"],
        "zone": zone,
        "title": clip(fields.get("title") if fields.get("title") not in (None, "") else existing.get("title"), field="title", required=True),
        "category": one_of(
            str(fields.get("category") or existing.get("category") or "general"),
            SOP_CATEGORIES,
            field="category",
        ),
        "cadence": one_of(
            str(fields.get("cadence") or existing.get("cadence") or "on_demand"),
            SOP_CADENCES,
            field="cadence",
        ),
        "next_due": require_iso_date(
            fields.get("next_due") if fields.get("next_due") not in (None,) else existing.get("next_due") or "",
            field="next_due",
            required=False,
        ),
        "last_completed_at": existing.get("last_completed_at") or "",
        "steps": parse_steps(steps_raw),
        "assignee": clip(
            fields.get("assignee") if fields.get("assignee") not in (None,) else existing.get("assignee") or "",
            field="assignee",
        ),
        "notes": clip(
            fields.get("notes") if fields.get("notes") not in (None,) else existing.get("notes") or "",
            field="notes",
            limit=2000,
        ),
        "archived": archived_flag,
    }
    if fields.get("last_completed_at") not in (None, ""):
        row["last_completed_at"] = clip(str(fields.get("last_completed_at")), field="last_completed_at", limit=40)
    return {"success": True, "sop": await store.upsert("sops", steward, row)}


async def delete_sop(store: FolioStore, steward: str, sop_id: str, *, archive: bool = True) -> dict[str, Any]:
    sop_id = require_id(sop_id, field="sop_id")
    row = await store.get_row("sops", steward, sop_id)
    if archive:
        row["archived"] = True
        saved = await store.upsert("sops", steward, row)
        return {"success": True, "sop_id": sop_id, "archived": True, "sop": saved}
    office_id = str(row.get("office_id") or "")
    for run in await _all_kind_rows(store, "sop_runs", steward, office_id=office_id, filters={"sop_id": sop_id}):
        await store.delete("sop_runs", steward, run["id"])
    deleted = await store.delete("sops", steward, sop_id)
    return {"success": deleted, "sop_id": sop_id, "archived": False}


async def complete_sop(store: FolioStore, steward: str, **fields: Any) -> dict[str, Any]:
    sop_id = require_id(str(fields.get("sop_id") or ""), field="sop_id")
    sop = await store.get_row("sops", steward, sop_id)
    if _archived(sop):
        raise FolioError("archived SOPs cannot be completed")
    office_id = str(sop.get("office_id") or "")
    completed_at = clip(str(fields.get("completed_at") or now_iso()), field="completed_at", limit=40, required=True)
    completed_on = completed_at[:10]
    require_iso_date(completed_on, field="completed_at")
    completed_by = clip(str(fields.get("completed_by") or steward), field="completed_by", limit=120)
    notes = clip(fields.get("notes") or "", field="notes", limit=2000)
    explicit_due = fields.get("next_due")
    if explicit_due not in (None, ""):
        next_due = require_iso_date(str(explicit_due), field="next_due")
    else:
        next_due = advance_due(str(sop.get("cadence") or "on_demand"), str(sop.get("next_due") or ""), completed_on=completed_on)
    work_order = None
    work_order_id = ""
    create_work_order = fields.get("create_work_order")
    if create_work_order in (True, "true", "True", "1", 1, "yes"):
        saved_order = await save_work_order(
            store,
            steward,
            office_id=office_id,
            task=str(sop.get("title") or "SOP run"),
            asset=str(sop.get("zone") or sop.get("subject_ref") or ""),
            assignee=str(sop.get("assignee") or ""),
            due=str(sop.get("next_due") or completed_on),
            status="done",
            priority="medium",
        )
        work_order = saved_order["work_order"]
        work_order_id = str(work_order.get("id") or "")
    run = {
        "id": new_id("run"),
        "office_id": office_id,
        "sop_id": sop_id,
        "completed_at": completed_at,
        "completed_by": completed_by,
        "notes": notes,
        "work_order_id": work_order_id,
    }
    saved_run = await store.upsert("sop_runs", steward, run)
    sop["last_completed_at"] = completed_at
    sop["next_due"] = next_due
    saved_sop = await store.upsert("sops", steward, sop)
    payload: dict[str, Any] = {"success": True, "sop": saved_sop, "run": saved_run}
    if work_order is not None:
        payload["work_order"] = work_order
        payload["work_order_ref"] = format_ref("work_order", office_id, work_order_id)
    return payload
