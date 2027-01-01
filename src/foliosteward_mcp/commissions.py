"""Commissions an office has let on CommissionMarket.

CommissionMarket, over TaskBooth, runs a commission: its terms, dates, people, and payments.
FolioSteward keeps the link, and what in the folio it is for. An answer shows CommissionMarket's own
title, dates, and standing whenever the caller can read them there, and what was last on file otherwise.
"""

from __future__ import annotations

import json
import re
from datetime import UTC, datetime
from typing import Any
from urllib.parse import urlsplit

from foliosteward_mcp import domain
from foliosteward_mcp.errors import FolioError, NotFound
from foliosteward_mcp.refs import KIND_TABLE, format_ref, parse_ref
from foliosteward_mcp.store import FolioStore, new_id
from foliosteward_mcp.taskbooth import (
    CONNECT_FIRST,
    UNAVAILABLE,
    TaskBoothError,
    TaskBoothNotConnected,
    craftsman_npub,
    task_team_ref,
)
from foliosteward_mcp.validate import clip, optional_id, page_bounds, require_id, require_iso_date

MARKET_URL = "https://commissionmarket.tollbooth-dpyc.com"
#: TaskBooth standings with nothing left to do. They sort last.
ENDED = {"paid", "rejected", "withdrawn", "missed", "expired"}
MAX_PEOPLE = 20


def market_href(task_id: str) -> str:
    return f"{MARKET_URL}/commissions/{task_id}"


def market_task_id(link: str) -> str:
    """The commission a CommissionMarket link opens. The bare id is taken too."""
    text = (link or "").strip()
    if "/" in text:
        parts = urlsplit(text if "//" in text else f"https://{text}")
        found = re.fullmatch(r"/commissions/([^/]+)(?:/edit)?/?", parts.path)
        text = found.group(1) if found and parts.netloc.lower() == urlsplit(MARKET_URL).netloc else ""
    if not text or text == "new":
        raise FolioError(f"market_url must be a commission's own page, such as {market_href('<id>')}")
    return require_id(text, field="market_url")


def _day(seconds: Any) -> str:
    return datetime.fromtimestamp(int(seconds), UTC).date().isoformat() if seconds else ""


def _facts(task: dict[str, Any]) -> dict[str, str]:
    """What CommissionMarket says of a commission, in the folio's terms."""
    return {
        "title": str(task.get("title") or ""),
        "created_on": _day(task.get("created_at")),
        "due": _day(task.get("needed_by")),
    }


def _names_office(ref: Any, office_id: str) -> dict[str, str] | None:
    """A task's ref, when it names this office or something in it."""
    try:
        parsed = parse_ref(str(ref or ""))
    except FolioError:
        return None
    return parsed if parsed["office_id"] == office_id else None


async def read_market(taskbooth: Any, caller: str, ref: str = "") -> tuple[list[dict[str, Any]], dict[str, str]]:
    """The commissions this caller can see on TaskBooth, and the fault when they cannot be read."""
    try:
        answer = await taskbooth.call(caller, "list_tasks", {"ref": ref} if ref else {})
    except TaskBoothNotConnected:
        return [], {"error": CONNECT_FIRST, "error_code": "taskbooth_connect"}
    except TaskBoothError:
        return [], {"error": UNAVAILABLE, "error_code": "taskbooth_unavailable"}
    return [task for task in answer.get("tasks") or answer.get("rows") or [] if isinstance(task, dict)], {}


async def _directory(store: FolioStore, steward: str, office_id: str) -> dict[str, dict[str, str]]:
    """Who each npub is in this office. A crew record wins over a directory entry, and that over a vendor."""
    found: dict[str, dict[str, str]] = {}
    for kind in ("staff", "person", "vendor"):
        for row in await domain._all_kind_rows(store, KIND_TABLE[kind], steward, office_id=office_id):
            if row.get("npub"):
                found.setdefault(str(row["npub"]), {"ref": format_ref(kind, office_id, row["id"]), "name": str(row.get("name") or "")})
    return found


async def _subject_of(store: FolioStore, steward: str, office_id: str, task: dict[str, Any]) -> tuple[str, str]:
    """The folio record a commission was opened from, when its refs name one this caller may see."""
    for ref in task.get("refs") or []:
        parsed = _names_office(ref, office_id)
        if parsed and parsed["kind"] != "office":
            try:
                row = await store.get_row(parsed["table"], steward, parsed["id"])
            except NotFound:
                continue
            if row.get("office_id") == office_id:
                return parsed["ref"], str(row.get("name") or row.get("title") or "")
    return "", ""


async def office_commissions(
    store: FolioStore, steward: str, office_id: str, tasks: list[dict[str, Any]], *, subject_ref: str = "",
) -> list[dict[str, Any]]:
    """An office's commissions: those on file, and those on CommissionMarket that name the office or a record in it."""
    kept = await domain._all_kind_rows(store, "commissions", steward, office_id=office_id)
    by_task = {str(task.get("task_id") or ""): task for task in tasks}
    on_file = {str(row["task_id"]) for row in kept}
    rows = [dict(row) for row in kept if not subject_ref or row.get("subject_ref") == subject_ref]
    for task_id, task in by_task.items():
        named = [parsed["ref"] for ref in task.get("refs") or [] if (parsed := _names_office(ref, office_id))]
        if task_id and task_id not in on_file and (subject_ref in named if subject_ref else named):
            rows.append({"office_id": office_id, "task_id": task_id, "people": []})

    directory: dict[str, dict[str, str]] | None = None
    for row in rows:
        row["href"] = market_href(row["task_id"])
        task = by_task.get(row["task_id"])
        if task is None:
            continue
        row.update({key: value for key, value in _facts(task).items() if value})
        row["status"] = str(task.get("standing") or task.get("status") or "")
        # One that names this office comes back by itself, so there is no link here to remove.
        row["named_here"] = any(_names_office(ref, office_id) for ref in task.get("refs") or [])
        if not row.get("subject_ref"):
            row["subject_ref"], row["subject"] = await _subject_of(store, steward, office_id, task)
        performer = str(task.get("performer") or "")
        if performer:
            if directory is None:
                directory = await _directory(store, steward, office_id)
            person = directory.get(performer) or {"ref": "", "name": f"{performer[:10]}…{performer[-4:]}"}
            if not any(person["ref"] and held.get("ref") == person["ref"] for held in row.get("people") or []):
                row["people"] = [{**person, "npub": performer}, *(row.get("people") or [])]
        elif isinstance(task.get("audience"), list):
            row["invited"] = len(task["audience"])
    return rows


def page_of(rows: list[dict[str, Any]], limit: int, offset: int) -> dict[str, Any]:
    """Work still going first, soonest due first, then what has ended, latest first."""
    size, skip = page_bounds(limit, offset)
    going = [row for row in rows if row.get("status") not in ENDED]
    ended = [row for row in rows if row.get("status") in ENDED]
    going.sort(key=lambda row: (row.get("due") or "9999", row.get("title") or ""))
    ended.sort(key=lambda row: row.get("due") or "", reverse=True)
    return {"success": True, "total": len(rows), "limit": size, "offset": skip, "rows": [*going, *ended][skip : skip + size]}


async def list_commissions(
    offices: list[tuple[FolioStore, str, str]], taskbooth: Any, caller: str, *, subject_ref: str = "",
    seat: Any = None, check: Any = None, limit: int = 20, offset: int = 0,
) -> dict[str, Any]:
    """Commissions in each office given as (store, owner, office_id), from one read of TaskBooth.

    When TaskBooth cannot be read, what is on file is still listed, and market_error says why the rest is missing.
    With subject_ref, only that record's, and its craftsmen are seated on the time-boxed team.
    """
    on_file = False
    if subject_ref:
        store, steward, office_id = offices[0]
        on_file = any(
            row.get("subject_ref") == subject_ref
            for row in await domain._all_kind_rows(store, "commissions", steward, office_id=office_id)
        )
    # A commission related here by hand does not carry the record's ref, so TaskBooth cannot filter for it.
    tasks, fault = await read_market(taskbooth, caller, "" if on_file else subject_ref)
    rows: list[dict[str, Any]] = []
    for store, steward, office_id in offices:
        rows += await office_commissions(store, steward, office_id, tasks, subject_ref=subject_ref)
    out = page_of(rows, limit, offset)
    if fault:
        out.update(market_error=fault["error"], market_error_code=fault["error_code"])
    if not subject_ref:
        return out

    out.update(ref=subject_ref, craftsmen=[])
    checks = []
    for task in tasks:
        npub = craftsman_npub(task)
        if not npub or subject_ref not in (task.get("refs") or []):
            continue
        hosted = task_team_ref(task)
        if hosted and check is not None:
            verdict = await check(hosted, npub)
            checks.append({"team_ref": hosted, "member_npub": npub, **verdict})
            if verdict.get("success") is not True:
                continue
        if seat is not None:
            out["craftsmen"].append(await seat(offices[0][2], offices[0][1], npub))
    if checks:
        out["team_checks"] = checks
    return out


async def _people(store: FolioStore, steward: str, office_id: str, raw: str | None, held: dict[str, Any]) -> list[dict[str, str]]:
    if raw is None:
        return list(held.get("people") or [])
    try:
        refs = json.loads(raw) if raw.strip().startswith("[") else [part.strip() for part in raw.split(",") if part.strip()]
    except json.JSONDecodeError as exc:
        raise FolioError("people must be a list of refs") from exc
    if not all(isinstance(ref, str) for ref in refs):
        raise FolioError("people must be a list of refs")
    if len(refs) > MAX_PEOPLE:
        raise FolioError(f"people may name at most {MAX_PEOPLE}")
    found: dict[str, dict[str, str]] = {}
    for given in refs:
        ref, name = await domain._task_link(
            store, steward, office_id, {"people_ref": given}, {}, "people", domain.TASK_ASSIGNEE_KINDS,
        )
        found[ref] = {"ref": ref, "name": name}
    return list(found.values())


async def save_commission(store: FolioStore, taskbooth: Any, steward: str, caller: str, **fields: Any) -> dict[str, Any]:
    """Relate a CommissionMarket commission to this office, or change what it is for and who is on it."""
    office = await domain._office(store, steward, str(fields.get("office_id") or ""))
    given = optional_id(fields.get("commission_id"), field="commission_id")
    held = await domain._on_file(store, "commissions", steward, given)
    if given and not held:
        raise NotFound(f"No commissions row answers to {given}")
    task_id = market_task_id(str(fields["market_url"])) if fields.get("market_url") else str(held.get("task_id") or "")
    if not task_id:
        raise FolioError("market_url is required: the link to the commission on CommissionMarket")
    tracked = await domain._all_kind_rows(store, "commissions", steward, office_id=office["id"])
    if any(row["task_id"] == task_id and row["id"] != given for row in tracked):
        raise FolioError("This office already tracks that commission.")
    if held and held["task_id"] != task_id:
        raise FolioError("A tracked commission keeps its link. Remove it and relate the other one.")

    facts: dict[str, str] = {}
    fault = ""
    try:
        facts = _facts((await taskbooth.call(caller, "get_task", {"task_id": task_id})).get("task") or {})
    except TaskBoothError as exc:
        fault = str(exc)
    told = {
        "title": clip(domain._kept(fields, held, "title"), field="title", limit=300),
        "created_on": require_iso_date(domain._kept(fields, held, "created_on"), field="created_on", required=False),
        "due": require_iso_date(domain._kept(fields, held, "due"), field="due", required=False),
    }
    row = {key: facts.get(key) or value for key, value in told.items()}
    if not row["title"]:
        raise FolioError(f"CommissionMarket could not be read, so give the commission a title. {fault}".strip())
    subject_ref, subject = await domain._task_link(
        store, steward, office["id"], {**fields, "subject": None if fields.get("subject_ref") is None else ""}, held,
        "subject", domain.TASK_SUBJECT_KINDS,
    )
    saved = await store.upsert("commissions", steward, {
        "id": held.get("id") or new_id("com"),
        "office_id": office["id"],
        "task_id": task_id,
        **row,
        "subject_ref": subject_ref,
        "subject": subject,
        "people": await _people(store, steward, office["id"], fields.get("people"), held),
    })
    return {"success": True, "commission": {**saved, "href": market_href(task_id)}}


async def delete_commission(store: FolioStore, steward: str, commission_id: str) -> dict[str, Any]:
    """Stop tracking a commission here. CommissionMarket keeps it."""
    commission_id = require_id(commission_id, field="commission_id")
    await store.get_row("commissions", steward, commission_id)
    return {"success": await store.delete("commissions", steward, commission_id), "commission_id": commission_id}
