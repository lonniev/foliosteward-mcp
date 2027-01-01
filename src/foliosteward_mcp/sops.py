"""Household manuals and recurring preventive maintenance."""

from __future__ import annotations

import calendar
import json
import re
from datetime import UTC, date, datetime, timedelta
from typing import Any

from foliosteward_mcp.domain import _all_kind_rows, save_task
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
MAX_BODY = 20_000
# A citation is an ordinary markdown link whose address is a folio ref.
_CITATION = re.compile(r"folio://[^\s)>\]\"']+")
CADENCE_DAYS = {
    "daily": 1,
    "weekly": 7,
}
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
    base = current_due or completed_on
    if cadence in CADENCE_DAYS:
        # A day's round recorded twice must not skip tomorrow's.
        if cadence == "daily" and base > completed_on:
            return base
        due, done, step = date.fromisoformat(base), date.fromisoformat(completed_on), CADENCE_DAYS[cadence]
        missed = max((done - due).days // step, 0)
        return (due + timedelta(days=step * (missed + 1))).isoformat()
    months = CADENCE_MONTHS.get(cadence)
    if not months:
        raise FolioError(f"cadence must be one of {', '.join(SOP_CADENCES)}")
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


def sop_body(row: dict[str, Any]) -> str:
    """The SOP's markdown. An SOP saved before markdown holds only a list of steps, so number those."""
    body = str(row.get("body") or "")
    if body:
        return body
    return "\n".join(f"{number}. {step}" for number, step in enumerate(row.get("steps") or [], start=1))


def present(row: dict[str, Any]) -> dict[str, Any]:
    """The SOP as tools return it: one markdown ``body``, and whether anybody has written it yet."""
    out = {key: value for key, value in row.items() if key != "steps"}
    out["body"] = sop_body(row)
    out["written"] = bool(out["body"].strip())
    return out


async def citations(store: FolioStore, steward: str, office_id: str, body: str) -> list[dict[str, str]]:
    """Every folio record the markdown links to. Refuses a link that leads nowhere in this office."""
    found: dict[str, dict[str, str]] = {}
    for link in _CITATION.findall(body):
        try:
            parsed = parse_ref(link)
        except FolioError as exc:
            raise FolioError(f"body links to {link}, which is not a folio ref") from exc
        if parsed["ref"] in found:
            continue
        refusal = f"body links to {link}, which is not in this office"
        if parsed["office_id"] != office_id:
            raise FolioError(refusal)
        try:
            row = await store.get_row(parsed["table"], steward, parsed["id"])
        except NotFound as exc:
            raise FolioError(refusal) from exc
        if parsed["kind"] != "office" and str(row.get("office_id") or "") != office_id:
            raise FolioError(refusal)
        name = row.get("name") or row.get("title") or row.get("filename") or row.get("policy_number") or ""
        found[parsed["ref"]] = {"ref": parsed["ref"], "kind": parsed["kind"], "name": str(name)}
    return list(found.values())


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
    return _flag(row.get("archived"))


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
        kept.append(present(row))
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


def _flag(value: Any) -> bool:
    return value if isinstance(value, bool) else str(value or "").strip().lower() in {"1", "true", "yes"}


async def save_sop(store: FolioStore, steward: str, **fields: Any) -> dict[str, Any]:
    """Create an SOP, or change the fields given. None keeps what is on file, and "" clears it."""
    office_id = require_id(str(fields.get("office_id") or ""), field="office_id")
    await store.get_row("offices", steward, office_id)
    sop_id = optional_id(fields.get("sop_id") or fields.get("id"), field="sop_id") or new_id("sop")
    try:
        existing = await store.get_row("sops", steward, sop_id)
    except NotFound:
        existing = {}
    if existing and str(existing.get("office_id") or "") != office_id:
        raise FolioError("sop_id does not name an SOP in this office")

    def kept(name: str) -> Any:
        value = fields.get(name)
        return (existing.get(name) or "") if value is None else value

    parsed = await require_sop_subject(
        store, steward, office_id, clip(fields.get("subject_ref") or existing.get("subject_ref"), field="subject_ref", required=True, limit=200),
    )
    zone = clip(kept("zone"), field="zone")
    if parsed["kind"] == "zone" and not zone:
        zone = str((await store.get_row("zones", steward, parsed["id"])).get("name") or "")
    if fields.get("body") is not None:
        body = fields["body"]
    elif fields.get("steps") not in (None, "", []):
        body = sop_body({"steps": parse_steps(fields["steps"])})
    else:
        body = sop_body(existing)
    body = clip(body, field="body", limit=MAX_BODY)
    cited = await citations(store, steward, office_id, body)
    row = {
        "id": sop_id,
        "office_id": office_id,
        "subject_ref": parsed["ref"],
        "zone": zone,
        "title": clip(fields.get("title") or existing.get("title"), field="title", required=True),
        "category": one_of(str(kept("category") or "general"), SOP_CATEGORIES, field="category"),
        "cadence": one_of(str(kept("cadence") or "on_demand"), SOP_CADENCES, field="cadence"),
        "next_due": require_iso_date(kept("next_due"), field="next_due", required=False),
        "last_completed_at": clip(str(fields.get("last_completed_at") or existing.get("last_completed_at") or ""), field="last_completed_at", limit=40),
        "steps": [],
        "body": body,
        "assignee": clip(kept("assignee"), field="assignee"),
        "notes": clip(kept("notes"), field="notes", limit=2000),
        "archived": _flag(kept("archived")),
    }
    return {"success": True, "sop": present(await store.upsert("sops", steward, row)), "citations": cited}


async def delete_sop(store: FolioStore, steward: str, sop_id: str, *, archive: bool = True) -> dict[str, Any]:
    sop_id = require_id(sop_id, field="sop_id")
    row = await store.get_row("sops", steward, sop_id)
    if archive:
        row["archived"] = True
        saved = await store.upsert("sops", steward, row)
        return {"success": True, "sop_id": sop_id, "archived": True, "sop": present(saved)}
    office_id = str(row.get("office_id") or "")
    for run in await _all_kind_rows(store, "sop_runs", steward, office_id=office_id, filters={"sop_id": sop_id}):
        await store.delete("sop_runs", steward, run["id"])
    deleted = await store.delete("sops", steward, sop_id)
    return {"success": deleted, "sop_id": sop_id, "archived": False}


def _saved_last(rows: list[dict[str, Any]]) -> dict[str, Any] | None:
    """The run saved most recently, which a backdated completed_at does not decide."""
    return max(reversed(rows), key=lambda row: str(row.get("created_at") or ""), default=None)


async def undo_run(store: FolioStore, steward: str, *, sop_id: str, run_id: str) -> dict[str, Any]:
    """Take back the last completed run: its record, its due date, and the Task it filed."""
    sop_id = require_id(sop_id, field="sop_id")
    run_id = require_id(run_id, field="undo_run_id")
    sop = await store.get_row("sops", steward, sop_id)
    office_id = str(sop.get("office_id") or "")
    rows = await _all_kind_rows(store, "sop_runs", steward, office_id=office_id, filters={"sop_id": sop_id})
    run = next((row for row in rows if row["id"] == run_id), None)
    if run is None:
        raise NotFound("That run is not on this SOP. It may already be undone.")
    if run is not _saved_last(rows):
        raise FolioError("Only the last run can be undone. Undo the later ones first.")
    # A run saved before prior_next_due was kept cannot say what the date was.
    known = run.get("prior_next_due") is not None
    # A date the steward has changed since the run is theirs, so it stays.
    restores = known and str(sop.get("next_due") or "") == str(run.get("next_due") or "")
    if restores:
        sop["next_due"] = str(run["prior_next_due"])
    if known:
        sop["last_completed_at"] = str(run.get("prior_completed_at") or "")
    else:
        sop["last_completed_at"] = max((str(row.get("completed_at") or "") for row in rows if row is not run), default="")
    saved = await store.upsert("sops", steward, sop)
    task_id = str(run.get("task_id") or "")
    if task_id:
        await store.delete("tasks", steward, task_id)
    await store.delete("sop_runs", steward, run_id)
    return {
        "success": True, "sop": present(saved), "undone_run_id": run_id,
        "next_due_restored": restores, "removed_task_id": task_id,
    }


async def recent_runs(store: FolioStore, steward: str, office_id: str, sop_id: str, *, limit: int = 10) -> list[dict[str, Any]]:
    """The last times an SOP was completed, newest first. ``can_undo`` marks the one saved last."""
    rows = await _all_kind_rows(store, "sop_runs", steward, office_id=office_id, filters={"sop_id": sop_id})
    last = _saved_last(rows)
    rows.sort(key=lambda row: str(row.get("completed_at") or ""), reverse=True)
    return [
        {
            **{key: str(row.get(key) or "") for key in ("id", "completed_at", "completed_by", "notes", "task_id")},
            "can_undo": row is last,
        }
        for row in rows[:limit]
    ]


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
    task = None
    task_id = ""
    if _flag(fields.get("create_task")):
        # The SOP's assignee may be text, or an npub: only the Task's own rules decide if it links.
        saved_task = await save_task(
            store,
            steward,
            office_id=office_id,
            title=str(sop.get("title") or "SOP run"),
            subject_ref=str(sop.get("subject_ref") or ""),
            assignee=str(sop.get("assignee") or ""),
            due=str(sop.get("next_due") or completed_on),
            status="done",
            completed_on=completed_on,
            sop_id=sop_id,
        )
        task = saved_task["task"]
        task_id = str(task.get("id") or "")
    run = {
        "id": new_id("run"),
        "office_id": office_id,
        "sop_id": sop_id,
        "completed_at": completed_at,
        "completed_by": completed_by,
        "notes": notes,
        "task_id": task_id,
        "next_due": next_due,
        "prior_next_due": str(sop.get("next_due") or ""),
        "prior_completed_at": str(sop.get("last_completed_at") or ""),
    }
    saved_run = await store.upsert("sop_runs", steward, run)
    sop["last_completed_at"] = completed_at
    sop["next_due"] = next_due
    saved_sop = await store.upsert("sops", steward, sop)
    payload: dict[str, Any] = {"success": True, "sop": present(saved_sop), "run": saved_run}
    if task is not None:
        payload["task"] = task
        payload["task_ref"] = format_ref("task", office_id, task_id)
    return payload
