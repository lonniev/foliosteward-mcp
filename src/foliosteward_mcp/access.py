"""Office membership through the shared Tollbooth group capability.

A FolioSteward ``office_id`` is the SDK ``group_id``. Records stay stored
under the office owner's npub. Callers reach them by membership role.
"""

from __future__ import annotations

import hashlib
import json
import time
from typing import Any

from tollbooth.groups import GroupPolicy, attach_your_roles
from tollbooth.identity_credential import (
    DEFAULT_GROUP_MEMBERSHIP_TTL_SECONDS,
    sign_group_membership,
)

from foliosteward_mcp import domain
from foliosteward_mcp.errors import FolioError, NotFound
from foliosteward_mcp.store import FolioStore
from foliosteward_mcp.validate import page_bounds, require_id, require_npub

FOLIO_GROUP_POLICY = GroupPolicy(
    roles=("principal", "steward", "staff", "advisor"),
    owner_role="principal",
    invite_roles=("principal", "steward"),
    remove_roles=("principal", "steward"),
)

WRITE_ROLES = ("principal", "steward")
ALL_ROLES = FOLIO_GROUP_POLICY.roles

# Staff keep the operations folio. Advisors keep the directory and consents.
READ_ROLES: dict[str, tuple[str, ...]] = {
    "offices": ALL_ROLES,
    "estates": ("principal", "steward", "staff"),
    "properties": ("principal", "steward", "staff"),
    "zones": ("principal", "steward", "staff"),
    "assets": ("principal", "steward", "staff"),
    "staff": ("principal", "steward", "staff"),
    "dispatches": ("principal", "steward", "staff"),
    "work_orders": ("principal", "steward", "staff"),
    "vendors": ("principal", "steward", "staff"),
    "devices": ("principal", "steward", "staff"),
    "rolodex": ("principal", "steward", "advisor"),
    "governance": ("principal", "steward", "advisor"),
    "decisions": ("principal", "steward", "advisor"),
}


def read_roles(kind: str) -> tuple[str, ...]:
    return READ_ROLES.get(kind, ALL_ROLES)


async def _groups(runtime: Any) -> Any:
    return await runtime.group_store()


async def ensure_office_group(runtime: Any, office_id: str, owner_npub: str, name: str) -> dict[str, Any]:
    """Create the office group if it is missing. The owner holds principal."""
    office_id = require_id(office_id, field="office_id")
    owner_npub = require_npub(owner_npub)
    store = await _groups(runtime)
    existing = await store.get(office_id)
    if existing is not None:
        return existing
    challenge = hashlib.sha256(f"group-owner:{office_id}:{owner_npub}".encode()).hexdigest()
    grant_json = sign_group_membership(
        owner_npub,
        owner_npub,
        runtime._get_nsec(),
        group_id=office_id,
        role=FOLIO_GROUP_POLICY.owner_role,
        origin="owner",
        challenge_hash=challenge,
        approver_sig=challenge,
        approver_event_id=f"owner-proof:{office_id}",
        ttl_seconds=DEFAULT_GROUP_MEMBERSHIP_TTL_SECONDS,
    )
    envelope = json.dumps({"grant": json.loads(grant_json)}, separators=(",", ":"))
    return await store.create(
        owner_npub,
        name=name or office_id,
        kind="family_office",
        envelope=envelope,
        expires_at=int(time.time()) + DEFAULT_GROUP_MEMBERSHIP_TTL_SECONDS,
        role=FOLIO_GROUP_POLICY.owner_role,
        group_id=office_id,
    )


async def bootstrap_owned_offices(runtime: Any, folio: FolioStore, npub: str) -> None:
    """Give offices created before groups a principal membership for their owner."""
    npub = require_npub(npub)
    page = await folio.list_rows("offices", npub, office_id="all", limit=100, offset=0)
    for row in page["rows"]:
        await ensure_office_group(runtime, row["id"], npub, str(row.get("name") or row["id"]))


async def office_owner(runtime: Any, folio: FolioStore, office_id: str, caller: str) -> str:
    office_id = require_id(office_id, field="office_id")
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
    return await runtime.your_roles_in(npub, office_id)


async def with_roles(runtime: Any, npub: str, office_id: str, payload: dict[str, Any]) -> dict[str, Any]:
    roles = await roles_in(runtime, npub, office_id)
    out = dict(payload)
    out["your_roles"] = roles
    if isinstance(out.get("office"), dict):
        out["office"] = attach_your_roles(out["office"], roles[0] if roles else None)
    if isinstance(out.get("row"), dict):
        out["row"] = {**out["row"], "your_roles": roles}
    if isinstance(out.get("rows"), list):
        out["rows"] = [{**row, "your_roles": roles if office_id != "all" else row.get("your_roles", roles)} for row in out["rows"]]
    return out


async def member_offices(runtime: Any, folio: FolioStore, npub: str) -> list[dict[str, Any]]:
    await bootstrap_owned_offices(runtime, folio, npub)
    store = await _groups(runtime)
    found: list[dict[str, Any]] = []
    offset = 0
    while True:
        page = await store.list_for_member(npub, limit=100, offset=offset)
        for group in page["groups"]:
            try:
                office = await folio.get_row("offices", group["owner_npub"], group["group_id"])
            except NotFound:
                continue
            found.append(attach_your_roles(office, group.get("role")))
        offset += len(page["groups"])
        if offset >= int(page["total"]) or not page["groups"]:
            break
    return found


async def list_offices(
    runtime: Any, folio: FolioStore, npub: str, *, office_id: str = "all", limit: int = 20, offset: int = 0,
) -> dict[str, Any]:
    rows = await member_offices(runtime, folio, npub)
    if office_id and office_id != "all":
        await require_office_role(runtime, npub, office_id, *read_roles("offices"))
        rows = [row for row in rows if row.get("id") == office_id]
    size, skip = page_bounds(limit, offset)
    page = rows[skip : skip + size]
    roles = await roles_in(runtime, npub, office_id) if office_id and office_id != "all" else []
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
    saved["office"] = attach_your_roles(saved["office"], roles[0] if roles else None)
    saved["your_roles"] = roles
    return saved


async def get_office(runtime: Any, folio: FolioStore, npub: str, office_id: str) -> dict[str, Any]:
    owner = await office_owner(runtime, folio, office_id, npub)
    await require_office_role(runtime, npub, office_id, *read_roles("offices"))
    row = await folio.get_row("offices", owner, office_id)
    roles = await roles_in(runtime, npub, office_id)
    return {"success": True, "row": attach_your_roles(row, roles[0] if roles else None), "your_roles": roles}


async def list_collection(
    runtime: Any,
    folio: FolioStore,
    kind: str,
    npub: str,
    *,
    office_id: str = "all",
    limit: int = 20,
    offset: int = 0,
    filters: dict[str, Any] | None = None,
) -> dict[str, Any]:
    allowed = read_roles(kind)
    if office_id and office_id != "all":
        owner = await office_owner(runtime, folio, office_id, npub)
        await require_office_role(runtime, npub, office_id, *allowed)
        page = await domain.list_collection(
            folio, kind, owner, office_id=office_id, limit=limit, offset=offset, filters=filters,
        )
        roles = await roles_in(runtime, npub, office_id)
        page["rows"] = [{**row, "your_roles": roles} for row in page["rows"]]
        page["your_roles"] = roles
        return page

    offices = await member_offices(runtime, folio, npub)
    gathered: list[dict[str, Any]] = []
    for office in offices:
        roles = list(office.get("your_roles") or [])
        if not roles or roles[0] not in allowed:
            continue
        owner = await office_owner(runtime, folio, office["id"], npub)
        chunk = await domain.list_collection(
            folio, kind, owner, office_id=office["id"], limit=100, offset=0, filters=filters,
        )
        gathered.extend({**row, "your_roles": roles} for row in chunk["rows"])
    size, skip = page_bounds(limit, offset)
    return {
        "success": True,
        "total": len(gathered),
        "limit": size,
        "offset": skip,
        "rows": gathered[skip : skip + size],
        "your_roles": [],
    }


async def owner_for_office_write(runtime: Any, folio: FolioStore, npub: str, office_id: str) -> str:
    owner = await office_owner(runtime, folio, office_id, npub)
    await require_office_role(runtime, npub, office_id, *WRITE_ROLES)
    return owner


async def get_record(runtime: Any, folio: FolioStore, kind: str, npub: str, row_id: str) -> dict[str, Any]:
    row = await folio.find_row(kind, require_id(row_id))
    office_id = str(row.get("office_id") or row.get("id") or "")
    await require_office_role(runtime, npub, office_id, *read_roles(kind))
    roles = await roles_in(runtime, npub, office_id)
    return {"success": True, "row": {**row, "your_roles": roles}, "your_roles": roles}


async def owner_for_record(runtime: Any, folio: FolioStore, kind: str, npub: str, row_id: str, *, write: bool) -> tuple[str, str]:
    row = await folio.find_row(kind, require_id(row_id))
    office_id = str(row.get("office_id") or "")
    owner = await office_owner(runtime, folio, office_id, npub)
    await require_office_role(runtime, npub, office_id, *(WRITE_ROLES if write else read_roles(kind)))
    return owner, office_id


async def list_pending_invites(runtime: Any, npub: str, *, limit: int = 20, offset: int = 0) -> dict[str, Any]:
    """Pending office invites for the calling npub. The SDK lists active groups only."""
    npub = require_npub(npub)
    store = await _groups(runtime)
    # GroupStore has no invite-by-member list. The in-memory and Neon stores
    # both keep memberships; FolioSteward reads pending rows through list_members
    # only after it knows the group. Invites are discovered from the caller's
    # vault query when the store exposes it, otherwise from a bounded scan of
    # groups the operator holds.
    lister = getattr(store, "list_invites_for", None)
    if callable(lister):
        page = await lister(npub, limit=limit, offset=offset)
        return {"success": True, **page, "your_roles": []}
    vault = getattr(store, "_vault", None)
    if vault is None:
        raise FolioError("Pending invites could not be listed just now.")
    size, skip = page_bounds(limit, offset)
    table = vault._t("group_members")
    groups = vault._t("groups")
    counted = await vault._execute(
        f"SELECT COUNT(*) AS n FROM {table} WHERE member_npub = $1 AND status = $2",
        [npub, "invited"],
    )
    rows = (counted.get("rows") or counted or [{}])
    total = int((rows[0] if rows else {}).get("n") or 0)
    found = await vault._execute(
        f"SELECT m.group_id, m.role, m.status, m.invited_by, m.expires_at, g.owner_npub "
        f"FROM {table} m JOIN {groups} g ON g.group_id = m.group_id "
        "WHERE m.member_npub = $1 AND m.status = $2 "
        "ORDER BY m.group_id LIMIT $3 OFFSET $4",
        [npub, "invited", size, skip],
    )
    members = list(found.get("rows") or found or [])
    return {
        "success": True,
        "total": total,
        "limit": size,
        "offset": skip,
        "rows": members,
        "your_roles": [],
    }
