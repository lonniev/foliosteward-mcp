"""Office membership through the shared Tollbooth group capability.

A FolioSteward ``office_id`` is the SDK ``group_id``. Records stay stored
under the office owner's npub. Callers reach them by membership role.
"""

from __future__ import annotations

import json
from typing import Any

from tollbooth.groups import attach_your_roles
from tollbooth.tools.teams import create_owned_team

from foliosteward_mcp import domain, payments, sops, teams
from foliosteward_mcp.errors import FolioError, NotFound
from foliosteward_mcp.reach import ALL_ROLES, Reach, groups_of, reach_for, reach_of, roles_at
from foliosteward_mcp.refs import parse_ref, stamp, stamp_payload
from foliosteward_mcp.rules import Level
from foliosteward_mcp.store import FolioStore
from foliosteward_mcp.validate import MAX_PAGE, page_bounds, page_cursor, require_id, require_npub

FOLIO_TEAM_POLICY = teams.FOLIO_TEAM_POLICY

WRITE_ROLES = roles_at(Level.MANAGE)

DOCUMENT_VISIBILITIES = ("office", "selected")
DOCUMENT_OFFICE_READERS = ("principal", "steward", "staff")


def document_visibility(row: dict[str, Any]) -> str:
    text = str(row.get("visibility") or "office").strip().lower()
    return text if text in DOCUMENT_VISIBILITIES else "office"


def document_allowed_npubs(row: dict[str, Any]) -> list[str]:
    raw = row.get("allowed_npubs") or []
    if isinstance(raw, str):
        try:
            raw = json.loads(raw)
        except json.JSONDecodeError:
            raw = []
    if not isinstance(raw, list):
        return []
    found: list[str] = []
    for item in raw:
        text = str(item or "").strip()
        if text and text not in found:
            found.append(text)
    return found


def is_office_principal(caller: str, owner: str, roles: list[str] | tuple[str, ...]) -> bool:
    return caller == owner or "principal" in roles


def can_read_document(
    caller: str,
    roles: list[str] | tuple[str, ...],
    owner: str,
    row: dict[str, Any],
) -> bool:
    if is_office_principal(caller, owner, roles):
        return True
    if document_visibility(row) == "office":
        return any(role in DOCUMENT_OFFICE_READERS for role in roles)
    return caller in document_allowed_npubs(row) and any(role in ALL_ROLES for role in roles)


def can_manage_document(
    caller: str,
    roles: list[str] | tuple[str, ...],
    owner: str,
    row: dict[str, Any],
) -> bool:
    if not can_read_document(caller, roles, owner, row):
        return False
    return is_office_principal(caller, owner, roles) or "steward" in roles


def require_document_read(
    caller: str,
    roles: list[str] | tuple[str, ...],
    owner: str,
    row: dict[str, Any],
) -> None:
    if not can_read_document(caller, roles, owner, row):
        raise FolioError("You cannot open that document.")


def require_document_manage(
    caller: str,
    roles: list[str] | tuple[str, ...],
    owner: str,
    row: dict[str, Any],
) -> None:
    if not can_manage_document(caller, roles, owner, row):
        raise FolioError("You cannot change that document.")


async def _groups(runtime: Any) -> Any:
    return await runtime.group_store()


async def _owned_offices(folio: FolioStore, npub: str) -> list[dict[str, Any]]:
    """Every office this npub owns, paging past the store's page cap."""
    found: list[dict[str, Any]] = []
    offset = 0
    while True:
        page = await folio.list_rows("offices", npub, office_id="all", limit=MAX_PAGE, offset=offset)
        found.extend(page["rows"])
        offset += len(page["rows"])
        if offset >= int(page["total"]) or not page["rows"]:
            return found


async def ensure_office_group(runtime: Any, office_id: str, owner_npub: str, name: str) -> dict[str, Any]:
    """Create the office group if it is missing. The owner holds principal."""
    office_id = require_id(office_id, field="office_id")
    owner_npub = require_npub(owner_npub)
    store = await _groups(runtime)
    existing = await store.get(office_id)
    if existing is not None:
        return existing
    created = await create_owned_team(
        runtime, owner_npub, name or office_id, "family_office", group_id=office_id,
    )
    await teams.ensure_office_teams(runtime, office_id, owner_npub, name or office_id)
    await teams.seat_member(runtime, office_id, owner_npub, "family", owner_npub, role="principal")
    return created


async def bootstrap_owned_offices(runtime: Any, folio: FolioStore, npub: str) -> None:
    """Give offices created before groups a principal membership, only when the group is missing."""
    npub = require_npub(npub)
    store = await _groups(runtime)
    for row in await _owned_offices(folio, npub):
        if await store.get(row["id"]) is None:
            await ensure_office_group(runtime, row["id"], npub, str(row.get("name") or row["id"]))


async def office_owner(runtime: Any, folio: FolioStore, office_id: str, caller: str) -> str:
    office_id = require_id(office_id, field="office_id")
    if office_id.startswith("npub1"):
        raise FolioError("office_id is missing or malformed")
    if caller:
        caller = require_npub(caller)
    group = await (await _groups(runtime)).get(office_id)
    if group is None:
        await bootstrap_owned_offices(runtime, folio, caller)
        group = await (await _groups(runtime)).get(office_id)
    if group is None:
        raise NotFound(f"No offices row answers to {office_id}")
    return str(group["owner_npub"])


async def require_office_role(runtime: Any, npub: str, office_id: str, *roles: str) -> None:
    refused = await runtime.require_group_role(npub, office_id, *roles)
    if refused is not None:
        raise FolioError(str(refused.get("error") or "You are not a member of that office."))


async def roles_in(runtime: Any, npub: str, office_id: str) -> list[str]:
    """The office role this npub holds, then its team seats."""
    return list(await groups_of(runtime, npub, office_id))


async def reach(runtime: Any, folio: FolioStore, npub: str, office_id: str) -> Reach:
    """How far the caller reaches in one office."""
    return await reach_for(runtime, folio, npub, office_id, await office_owner(runtime, folio, office_id, npub))


async def reading(runtime: Any, folio: FolioStore, npub: str, office_id: str, kind: str) -> tuple[Any, str]:
    """The store as this caller sees it, and the office's owner. Refused when nothing of this kind could show."""
    mine = await reach(runtime, folio, npub, office_id)
    if not mine.may_see_some(kind):
        raise mine.refuse(Level.VIEW, kind)
    return mine.view(), mine.owner


async def office_changes(runtime: Any, folio: FolioStore, npub: str, office_id: str) -> dict[str, Any]:
    """A stamp for each kind of record in one office. A stamp changes when a row of that kind is added, changed, or removed."""
    owner = await office_owner(runtime, folio, office_id, npub)
    if not await roles_in(runtime, npub, office_id):
        raise FolioError("You are not a member of that office.")
    return {"success": True, "office_id": office_id, "stamps": await folio.change_stamps(owner, office_id)}


async def with_roles(
    runtime: Any, npub: str, office_id: str, payload: dict[str, Any], *, row_kind: str = "",
) -> dict[str, Any]:
    roles = await roles_in(runtime, npub, office_id)
    out = stamp_payload(dict(payload), row_kind=row_kind)
    out["your_roles"] = roles
    if isinstance(out.get("office"), dict):
        out["office"] = attach_your_roles(out["office"], roles[0] if roles else None)
    if isinstance(out.get("row"), dict):
        out["row"] = {**out["row"], "your_roles": roles}
    if isinstance(out.get("rows"), list):
        out["rows"] = [{**row, "your_roles": roles if office_id != "all" else row.get("your_roles", roles)} for row in out["rows"]]
    return out


async def _with_history(folio: FolioStore, owner: str, kind: str, row: dict[str, Any]) -> dict[str, Any]:
    stamped = stamp(kind, row)
    if kind in {"vendors", "assets"}:
        return await payments.attach_history(folio, owner, kind, stamped)
    return stamped


async def member_reaches(runtime: Any, folio: FolioStore, npub: str) -> list[tuple[dict[str, Any], Reach]]:
    """Each office this npub can enter, by a role or by a team seat, with its reach there."""
    await bootstrap_owned_offices(runtime, folio, npub)
    store = await _groups(runtime)
    found: list[tuple[dict[str, Any], Reach]] = []
    seen: set[str] = set()
    offset = 0
    while True:
        page = await store.list_for_member(npub, limit=MAX_PAGE, offset=offset)
        for group in page["groups"]:
            office_id = teams.office_of(group)
            if office_id in seen:
                continue
            try:
                office = await folio.get_row("offices", group["owner_npub"], office_id)
            except NotFound:
                continue
            seen.add(office_id)
            mine = await reach_of(runtime, folio, npub, office_id, group["owner_npub"])
            if mine.standing:
                found.append(({**office, "your_roles": list(mine.groups)}, mine))
        offset += len(page["groups"])
        if offset >= int(page["total"]) or not page["groups"]:
            return found


async def member_offices(runtime: Any, folio: FolioStore, npub: str) -> list[dict[str, Any]]:
    return [office for office, _ in await member_reaches(runtime, folio, npub)]


async def list_offices(
    runtime: Any, folio: FolioStore, npub: str, *, office_id: str = "all", limit: int = 20, offset: int = 0,
) -> dict[str, Any]:
    rows = await member_offices(runtime, folio, npub)
    if office_id and office_id != "all":
        await (await reach(runtime, folio, npub, office_id)).require(Level.VIEW, "offices")
        rows = [row for row in rows if row.get("id") == office_id]
    size, skip = page_bounds(limit, offset)
    page = rows[skip : skip + size]
    roles = await roles_in(runtime, npub, office_id) if office_id and office_id != "all" else []
    page = [stamp("offices", row) for row in page]
    return {"success": True, "total": len(rows), "limit": size, "offset": skip, "rows": page, "your_roles": roles}


async def save_office(runtime: Any, folio: FolioStore, npub: str, **fields: Any) -> dict[str, Any]:
    office_id = str(fields.get("office_id") or fields.get("id") or "")
    if office_id:
        owner = await office_owner(runtime, folio, office_id, npub)
        await require_office_role(runtime, npub, office_id, *WRITE_ROLES)
        saved = await domain.save_office(folio, owner, **fields)
    else:
        saved = await domain.save_office(folio, npub, **fields)
        office = saved["office"]
        await ensure_office_group(runtime, office["id"], npub, str(office.get("name") or office["id"]))
        owner = npub
    roles = await roles_in(runtime, npub, saved["office"]["id"])
    saved["office"] = stamp("offices", attach_your_roles(saved["office"], roles[0] if roles else None))
    saved["your_roles"] = roles
    return saved


async def get_office(runtime: Any, folio: FolioStore, npub: str, office_id: str) -> dict[str, Any]:
    mine = await reach(runtime, folio, npub, office_id)
    await mine.require(Level.VIEW, "offices")
    row = await folio.get_row("offices", mine.owner, office_id)
    roles = await roles_in(runtime, npub, office_id)
    stamped = stamp("offices", attach_your_roles(row, roles[0] if roles else None))
    return {"success": True, "row": stamped, "your_roles": roles}


async def _office_rows(
    folio: FolioStore, kind: str, owner: str, office_id: str, filters: dict[str, Any] | None,
) -> list[dict[str, Any]]:
    found: list[dict[str, Any]] = []
    offset = 0
    while True:
        chunk = await domain.list_collection(
            folio, kind, owner, office_id=office_id, limit=MAX_PAGE, offset=offset, filters=filters,
        )
        found.extend(chunk["rows"])
        offset += len(chunk["rows"])
        if offset >= int(chunk["total"]) or not chunk["rows"]:
            return found


async def list_collection(
    runtime: Any,
    folio: FolioStore,
    kind: str,
    npub: str,
    *,
    office_id: str = "all",
    limit: int = 20,
    offset: int = 0,
    cursor: str = "",
    filters: dict[str, Any] | None = None,
) -> dict[str, Any]:
    limit, offset = page_cursor(limit, offset, cursor)
    if office_id and office_id != "all":
        folio, owner = await reading(runtime, folio, npub, office_id, kind)
        page = await domain.list_collection(
            folio, kind, owner, office_id=office_id, limit=limit, offset=offset, filters=filters,
        )
        roles = await roles_in(runtime, npub, office_id)
        decorated = []
        for row in page["rows"]:
            item = await _with_history(folio, owner, kind, row)
            if kind == "staff":
                item = await teams.resolve_staff_membership(runtime, office_id, item)
            decorated.append({**item, "your_roles": roles})
        page["rows"] = decorated
        page["your_roles"] = roles
        if kind in {"properties", "assets"}:
            page["rows"] = [domain.with_tags(kind, row) for row in page["rows"]]
        return page

    offices = [(office, mine) for office, mine in await member_reaches(runtime, folio, npub) if mine.may_see_some(kind)]
    gathered: list[dict[str, Any]] = []
    for office, mine in offices:
        seen = mine.view()
        for row in await _office_rows(seen, kind, mine.owner, office["id"], filters):
            item = await _with_history(seen, mine.owner, kind, row)
            if kind == "staff":
                item = await teams.resolve_staff_membership(runtime, office["id"], item)
            if kind in {"properties", "assets"}:
                item = domain.with_tags(kind, item)
            gathered.append({**item, "your_roles": office["your_roles"]})
    size, skip = page_cursor(limit, offset, cursor)
    page = {
        "success": True,
        "total": len(gathered),
        "limit": size,
        "offset": skip,
        "rows": gathered[skip : skip + size],
        "your_roles": [],
    }
    if kind in {"properties", "assets"}:
        catalog_rows: list[dict[str, Any]] = []
        base = {key: value for key, value in (filters or {}).items() if key not in {"tags", "match", "category"}}
        for office, mine in offices:
            rows = await _office_rows(mine.view(), kind, mine.owner, office["id"], base or None)
            catalog_rows.extend(domain.with_tags(kind, row) for row in rows)
        page["tags_in_use"] = domain.tags_in_use(catalog_rows)
        page["match"] = str((filters or {}).get("match") or "all")
    return page


async def property_states(runtime: Any, folio: FolioStore, npub: str, office_id: str) -> list[str]:
    """State codes of the properties this caller may read, in one office or in all of them."""
    refused = await runtime.require_caller_proof(npub)
    if refused is not None:
        raise FolioError(str(refused.get("error") or "Prove this npub to read an office."))
    found: set[str] = set()
    offset = 0
    while True:
        page = await list_collection(
            runtime, folio, "properties", npub, office_id=office_id, limit=MAX_PAGE, offset=offset,
        )
        found.update(str(row.get("state") or "").strip().upper() for row in page["rows"])
        offset += len(page["rows"])
        if offset >= int(page["total"]) or not page["rows"]:
            return sorted(found - {""})


async def owner_for_office_write(runtime: Any, folio: FolioStore, npub: str, office_id: str) -> str:
    """For what stays with the principal and stewards: the office itself, its members, and its rules."""
    owner = await office_owner(runtime, folio, office_id, npub)
    await require_office_role(runtime, npub, office_id, *WRITE_ROLES)
    return owner


async def owner_for_save(
    runtime: Any, folio: FolioStore, npub: str, office_id: str, kind: str, row_id: str = "", **placed: Any,
) -> str:
    """The gate for saving one record. ``placed`` is where the caller puts it: a subject_ref, property_id, or estate_id.

    An update must be allowed where the record is now and where it would go.
    """
    mine = await reach(runtime, folio, npub, office_id)
    held: dict[str, Any] = {}
    if row_id:
        try:
            held = await folio.get_row(kind, mine.owner, require_id(row_id))
        except NotFound:
            held = {}
    if held and str(held.get("office_id") or "") != office_id:
        raise NotFound(f"No {kind} row in this office answers to {row_id}")
    moved = {**held, **{key: value for key, value in placed.items() if value is not None}}
    await mine.require(Level.MANAGE, kind, *([held] if held else []), moved)
    return mine.owner


async def get_record(runtime: Any, folio: FolioStore, kind: str, npub: str, row_id: str) -> dict[str, Any]:
    row = await folio.find_row(kind, require_id(row_id))
    office_id = str(row.get("office_id") or row.get("id") or "")
    mine = await reach(runtime, folio, npub, office_id)
    await mine.require(Level.VIEW, kind, row)
    owner, roles, folio = mine.owner, list(mine.groups), mine.view()
    if kind == "documents":
        require_document_read(npub, roles, owner, row)
        from foliosteward_mcp.vault import decorate_document

        row = decorate_document(row)
    stamped = await _with_history(folio, owner, kind, row)
    if kind == "staff":
        stamped = await teams.resolve_staff_membership(runtime, office_id, stamped)
    if kind in {"properties", "assets"}:
        stamped = domain.with_tags(kind, stamped)
        stamped = await domain.attach_subject_picture(folio, owner, kind, stamped)
    return {"success": True, "row": {**stamped, "your_roles": roles}, "your_roles": roles}


async def get_by_ref(runtime: Any, folio: FolioStore, npub: str, ref: str) -> dict[str, Any]:
    """Resolve a folio URI with the same permission checks as the record's get path."""
    parsed = parse_ref(ref)
    if parsed["kind"] == "office":
        found = await get_office(runtime, folio, npub, parsed["office_id"])
        found["ref"] = parsed["ref"]
        found["kind"] = "office"
        return found
    row = await folio.find_row(parsed["table"], parsed["id"])
    office_id = str(row.get("office_id") or "")
    if office_id != parsed["office_id"]:
        raise NotFound(f"No {parsed['table']} row answers to {parsed['ref']}")
    found = await get_record(runtime, folio, parsed["table"], npub, parsed["id"])
    if parsed["kind"] == "sop" and isinstance(found.get("row"), dict):
        found["row"] = sops.present(found["row"])
        owner = await office_owner(runtime, folio, office_id, npub)
        found["row"]["recent_runs"] = await sops.recent_runs(folio, owner, office_id, parsed["id"])
    found["ref"] = parsed["ref"]
    found["kind"] = parsed["kind"]
    return found


async def owner_for_record(
    runtime: Any, folio: FolioStore, kind: str, npub: str, row_id: str, *, write: bool, level: Level | None = None,
) -> tuple[str, str]:
    row = await folio.find_row(kind, require_id(row_id))
    office_id = str(row.get("office_id") or "")
    mine = await reach(runtime, folio, npub, office_id)
    await mine.require(level or (Level.MANAGE if write else Level.VIEW), kind, row)
    owner = mine.owner
    if kind == "documents":
        roles = await roles_in(runtime, npub, office_id)
        if write:
            require_document_manage(npub, roles, owner, row)
        else:
            require_document_read(npub, roles, owner, row)
    return owner, office_id


async def refuse_holder(
    runtime: Any, folio: FolioStore, asker: Reach, subject_ref: str, npub: str, *person_ids: str,
) -> None:
    """Refuse a booking for someone a rule keeps from using its subject. A guest with no rule here is fine."""
    people = {npub} if npub else set()
    for person_id in filter(None, person_ids):
        try:
            people.add(str((await folio.get_row("rolodex", asker.owner, require_id(person_id))).get("npub") or ""))
        except NotFound:
            pass  # bookings names the missing person
    for person in people - {"", asker.npub}:
        level, rule = await (await reach_of(runtime, folio, person, asker.office_id, asker.owner)).why("bookings", {"subject_ref": subject_ref})
        if rule is not None and level < Level.USE:
            raise FolioError("The person this booking is for may not use that. A principal or steward can override when they ask for it or confirm it.")


async def list_pending_invites(runtime: Any, npub: str, *, limit: int = 20, offset: int = 0) -> dict[str, Any]:
    """Pending office invites for the calling npub."""
    npub = require_npub(npub)
    size, skip = page_bounds(limit, offset)
    page = await (await _groups(runtime)).list_invites_for(npub, limit=size, offset=skip)
    return {
        "success": True,
        "total": page["total"],
        "limit": page["limit"],
        "offset": page["offset"],
        "rows": page["invites"],
        "your_roles": [],
    }
