"""FolioSteward teams on today's SDK group API.

Every membership call goes through this module. When the SDK grows
``team_*`` names, this is the one file that changes.

An office keeps its access group (``office_id`` is the group_id). Beside
it sit four labeled teams: crew, family, craftsmen, and advisors. Staff
rows point at a crew membership instead of repeating the roster.
"""

from __future__ import annotations

import time
from typing import Any

from tollbooth.tools.groups import create_owned_group

from foliosteward_mcp.errors import FolioError
from foliosteward_mcp.validate import require_id, require_npub

TEAM_LABELS = ("crew", "family", "craftsmen", "advisors")
TEAM_KIND = {
    "crew": "crew",
    "family": "family",
    "craftsmen": "craftsmen",
    "advisors": "advisors",
}
TEAM_ROLE = {
    "crew": "staff",
    "family": "principal",
    "craftsmen": "staff",
    "advisors": "advisor",
}
#: Spec default: a commissioned craftsman stays on the team for ninety days.
CRAFTSMEN_TTL_SECONDS = 90 * 24 * 3600

ROLE_CAPABILITIES: dict[str, tuple[str, ...]] = {
    "principal": ("manage", "act", "view", "fund"),
    "steward": ("manage", "act", "view", "fund"),
    "staff": ("act", "view"),
    "advisor": ("view",),
}


def capabilities_for(role: str) -> list[str]:
    return list(ROLE_CAPABILITIES.get(role, ()))


def team_id(office_id: str, label: str) -> str:
    office_id = require_id(office_id, field="office_id")
    if label not in TEAM_LABELS:
        raise FolioError(f"team label must be one of {', '.join(TEAM_LABELS)}")
    return require_id(f"{office_id}:{label}", field="team_id")


def parse_team_id(value: str) -> tuple[str, str]:
    text = require_id(value, field="team_id")
    if ":" not in text:
        raise FolioError("team_id must be <office_id>:<label>")
    office_id, label = text.rsplit(":", 1)
    if label not in TEAM_LABELS:
        raise FolioError(f"team label must be one of {', '.join(TEAM_LABELS)}")
    return office_id, label


async def _store(runtime: Any) -> Any:
    return await runtime.group_store()


async def ensure_team(runtime: Any, office_id: str, owner_npub: str, label: str, name: str = "") -> dict[str, Any]:
    """Create one labeled team if it is missing. The office owner holds the team's owner role."""
    gid = team_id(office_id, label)
    owner_npub = require_npub(owner_npub)
    store = await _store(runtime)
    existing = await store.get(gid)
    if existing is not None:
        return existing
    return await create_owned_group(
        runtime, owner_npub, name or f"{label} · {office_id}", TEAM_KIND[label], group_id=gid,
    )


async def ensure_office_teams(runtime: Any, office_id: str, owner_npub: str, office_name: str = "") -> list[dict[str, Any]]:
    teams = []
    for label in TEAM_LABELS:
        teams.append(await ensure_team(runtime, office_id, owner_npub, label, f"{office_name or office_id} {label}"))
    return teams


async def get_team(runtime: Any, office_id: str, label: str) -> dict[str, Any] | None:
    return await (await _store(runtime)).get(team_id(office_id, label))


async def list_members(
    runtime: Any, office_id: str, label: str, *, status: str = "active", limit: int = 20, offset: int = 0,
) -> dict[str, Any]:
    store = await _store(runtime)
    gid = team_id(office_id, label)
    if await store.get(gid) is None:
        return {"members": [], "total": 0, "limit": limit, "offset": offset}
    page = await store.list_members(gid, limit=limit, offset=offset, status=status)
    members = []
    for row in page.get("members") or []:
        role = str(row.get("role") or "")
        members.append({
            **row,
            "team_id": gid,
            "label": label,
            "capabilities": capabilities_for(role),
        })
    return {**page, "members": members, "team_id": gid, "label": label}


async def get_member(runtime: Any, office_id: str, label: str, member_npub: str) -> dict[str, Any] | None:
    member_npub = require_npub(member_npub)
    row = await (await _store(runtime)).get_member(team_id(office_id, label), member_npub)
    if row is None:
        return None
    return {**row, "team_id": team_id(office_id, label), "label": label, "capabilities": capabilities_for(str(row.get("role") or ""))}


async def seat_member(
    runtime: Any,
    office_id: str,
    owner_npub: str,
    label: str,
    member_npub: str,
    *,
    role: str = "",
    ttl_seconds: int = 0,
) -> dict[str, Any]:
    """Record an active membership. Used for crew roster seats and time-boxed craftsmen."""
    await ensure_team(runtime, office_id, owner_npub, label)
    member_npub = require_npub(member_npub, field="member_npub")
    role = role or TEAM_ROLE[label]
    store = await _store(runtime)
    gid = team_id(office_id, label)
    now = int(time.time())
    current = await store.get_member(gid, member_npub)
    expires_at = now + (ttl_seconds or (CRAFTSMEN_TTL_SECONDS if label == "craftsmen" else 10 * 365 * 24 * 3600))
    if current and current.get("status") == "active" and int(current.get("expires_at") or 0) > now:
        if label == "craftsmen" and ttl_seconds:
            current["expires_at"] = expires_at
        return {**current, "team_id": gid, "label": label, "capabilities": capabilities_for(str(current.get("role") or role))}
    invited = await store.put_invite(gid, member_npub, role=role, invited_by=owner_npub, expires_at=expires_at)
    if invited or (current and current.get("status") == "invited"):
        await store.activate(gid, member_npub, envelope="{}", expires_at=expires_at)
    seated = await store.get_member(gid, member_npub)
    if seated is None:
        raise FolioError("The team membership could not be saved.")
    return {**seated, "team_id": gid, "label": label, "capabilities": capabilities_for(role)}


async def resolve_staff_membership(runtime: Any, office_id: str, row: dict[str, Any]) -> dict[str, Any]:
    """Fill npub and role from the crew membership when the staff row points at one."""
    out = dict(row)
    member_npub = str(out.get("member_npub") or out.get("npub") or "")
    team = str(out.get("team_id") or "")
    if team and member_npub:
        try:
            office, label = parse_team_id(team)
        except FolioError:
            office, label = office_id, "crew"
        member = await get_member(runtime, office or office_id, label, member_npub)
        if member and member.get("status") == "active":
            out["npub"] = member["member_npub"]
            out["member_npub"] = member["member_npub"]
            out["team_id"] = member["team_id"]
            out["membership_role"] = member.get("role") or ""
            out["capabilities"] = member.get("capabilities") or capabilities_for(str(member.get("role") or ""))
            if not out.get("role"):
                out["role"] = member.get("role") or ""
            return out
    if member_npub:
        out["npub"] = member_npub
        out.setdefault("member_npub", member_npub)
    out.setdefault("capabilities", capabilities_for(str(out.get("membership_role") or "staff")))
    return out
