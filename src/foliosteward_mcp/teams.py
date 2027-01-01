"""FolioSteward office labels on the SDK team model.

crew, family, craftsmen, and advisors are FolioSteward kinds. Membership,
capabilities, expiry, and team refs come from tollbooth-dpyc.
"""

from __future__ import annotations

import hashlib
import json
from typing import Any

from tollbooth.clock import now_int
from tollbooth.identity_credential import sign_group_membership
from tollbooth.teams import TeamPolicy, format_team_ref, membership_ttl_seconds, parse_team_handle, require_team_id
from tollbooth.tools.teams import create_owned_team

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
#: Commissioned craftsmen stay for the SDK's longest named membership.
CRAFTSMEN_EXPIRES_IN = "90d"

FOLIO_TEAM_POLICY = TeamPolicy(
    roles=("principal", "steward", "staff", "advisor"),
    owner_role="principal",
    capabilities={
        "principal": ("manage", "act", "view", "fund"),
        "steward": ("manage", "act", "view", "fund"),
        "staff": ("act", "view"),
        "advisor": ("view",),
    },
    kind_labels={
        "family_office": "Family office",
        "crew": "Crew",
        "family": "Family",
        "craftsmen": "Craftsmen",
        "advisors": "Advisors",
    },
    role_labels={
        "principal": "Principal",
        "steward": "Steward",
        "staff": "Staff",
        "advisor": "Advisor",
    },
)


def team_id(office_id: str, label: str) -> str:
    office_id = require_id(office_id, field="office_id")
    if label not in TEAM_LABELS:
        raise FolioError(f"team label must be one of {', '.join(TEAM_LABELS)}")
    return require_team_id(f"{office_id}:{label}")


def parse_team_id(value: str, *, home_npub: str = "") -> tuple[str, str]:
    text = str(value or "").strip()
    if "@" in text:
        if not home_npub:
            raise FolioError("team_ref is missing or malformed.")
        try:
            text = parse_team_handle(text, home_npub=home_npub)
        except ValueError as exc:
            raise FolioError(str(exc)) from exc
    text = require_id(text, field="team_id")
    if ":" not in text:
        raise FolioError("team_id must be <office_id>:<label>")
    office_id, label = text.rsplit(":", 1)
    if label not in TEAM_LABELS:
        raise FolioError(f"team label must be one of {', '.join(TEAM_LABELS)}")
    return office_id, label


def office_of(group: dict[str, Any]) -> str:
    """The office a group is, or the office whose team it is."""
    group_id = str(group["group_id"])
    head, _, label = group_id.rpartition(":")
    return str(group.get("parent_id") or "") or (head if head and label in TEAM_LABELS else group_id)


def team_ref_for(runtime: Any, office_id: str, label: str) -> str:
    return format_team_ref(team_id(office_id, label), runtime.operator_npub())


async def _store(runtime: Any) -> Any:
    return await runtime.group_store()


def _expires_in(label: str, ttl_seconds: int) -> str:
    if ttl_seconds:
        return f"{int(ttl_seconds)}s"
    if label == "craftsmen":
        return CRAFTSMEN_EXPIRES_IN
    return ""


async def ensure_team(runtime: Any, office_id: str, owner_npub: str, label: str, name: str = "") -> dict[str, Any]:
    """Create one labeled team if it is missing. The office owner holds principal."""
    gid = team_id(office_id, label)
    owner_npub = require_npub(owner_npub)
    store = await _store(runtime)
    existing = await store.get(gid)
    if existing is not None:
        return existing
    parent_id = office_id if await store.get(office_id) is not None else ""
    return await create_owned_team(
        runtime, owner_npub, name or f"{label} · {office_id}", TEAM_KIND[label],
        group_id=gid, parent_id=parent_id,
    )


async def ensure_office_teams(runtime: Any, office_id: str, owner_npub: str, office_name: str = "") -> list[dict[str, Any]]:
    created = []
    for label in TEAM_LABELS:
        created.append(await ensure_team(runtime, office_id, owner_npub, label, f"{office_name or office_id} {label}"))
    return created


async def get_team(runtime: Any, office_id: str, label: str) -> dict[str, Any] | None:
    return await (await _store(runtime)).get(team_id(office_id, label))


def _member_view(runtime: Any, office_id: str, label: str, row: dict[str, Any]) -> dict[str, Any]:
    role = str(row.get("role") or "")
    gid = team_id(office_id, label)
    return {
        **row,
        "team_id": gid,
        "team_ref": format_team_ref(gid, runtime.operator_npub()),
        "label": label,
        "capabilities": list(FOLIO_TEAM_POLICY.caps_for(role)),
    }


async def list_members(
    runtime: Any, office_id: str, label: str, *, status: str = "active", limit: int = 20, offset: int = 0,
) -> dict[str, Any]:
    store = await _store(runtime)
    gid = team_id(office_id, label)
    if await store.get(gid) is None:
        return {"members": [], "total": 0, "limit": limit, "offset": offset}
    page = await store.list_members(gid, limit=limit, offset=offset, status=status)
    members = [_member_view(runtime, office_id, label, row) for row in page.get("members") or []]
    return {
        **page,
        "members": members,
        "team_id": gid,
        "team_ref": format_team_ref(gid, runtime.operator_npub()),
        "label": label,
    }


async def get_member(runtime: Any, office_id: str, label: str, member_npub: str) -> dict[str, Any] | None:
    member_npub = require_npub(member_npub)
    row = await (await _store(runtime)).get_member(team_id(office_id, label), member_npub)
    if row is None:
        return None
    return _member_view(runtime, office_id, label, row)


async def _sign_seat(
    runtime: Any, team: dict[str, Any], member_npub: str, role: str, ttl: int,
) -> tuple[str, int]:
    challenge = hashlib.sha256(f"seat:{team['group_id']}:{member_npub}:{role}".encode()).hexdigest()
    grant_json = sign_group_membership(
        member_npub, team["owner_npub"], runtime._get_nsec(),
        group_id=team["group_id"], role=role, origin="invite",
        challenge_hash=challenge, approver_sig=challenge,
        approver_event_id=f"seat:{team['group_id']}:{member_npub}",
        ttl_seconds=ttl,
    )
    envelope = json.dumps({"grant": json.loads(grant_json)}, separators=(",", ":"))
    return envelope, now_int() + ttl


async def seat_member(
    runtime: Any,
    office_id: str,
    owner_npub: str,
    label: str,
    member_npub: str,
    *,
    role: str = "",
    ttl_seconds: int = 0,
    expires_in: str = "",
) -> dict[str, Any]:
    """Record a signed active membership for a roster seat or a time-boxed craftsman."""
    team = await ensure_team(runtime, office_id, owner_npub, label)
    member_npub = require_npub(member_npub, field="member_npub")
    role = role or TEAM_ROLE[label]
    if not FOLIO_TEAM_POLICY.allows(role):
        raise FolioError(f"role must be one of {', '.join(FOLIO_TEAM_POLICY.roles)}")
    store = await _store(runtime)
    gid = team_id(office_id, label)
    current = await store.get_member(gid, member_npub)
    if member_npub == team["owner_npub"]:
        if current is None:
            raise FolioError("The team owner membership is missing.")
        return _member_view(runtime, office_id, label, current)
    try:
        ttl = membership_ttl_seconds(expires_in or _expires_in(label, ttl_seconds))
    except ValueError as exc:
        raise FolioError(str(exc)) from exc
    if current and current.get("status") == "active" and await runtime.membership_valid(team, current):
        if label == "craftsmen" and (ttl_seconds or expires_in):
            envelope, expires_at = await _sign_seat(runtime, team, member_npub, str(current.get("role") or role), ttl)
            await store.update_member(gid, member_npub, role=str(current.get("role") or role), envelope=envelope, expires_at=expires_at)
            current = await store.get_member(gid, member_npub) or current
        return _member_view(runtime, office_id, label, current)
    await store.put_invite(
        gid, member_npub, role=role, invited_by=owner_npub,
        expires_at=now_int() + ttl, membership_ttl=ttl,
    )
    envelope, expires_at = await _sign_seat(runtime, team, member_npub, role, ttl)
    if current and current.get("status") == "active":
        await store.update_member(gid, member_npub, role=role, envelope=envelope, expires_at=expires_at)
    else:
        await store.activate(gid, member_npub, envelope=envelope, expires_at=expires_at)
    seated = await store.get_member(gid, member_npub)
    if seated is None:
        raise FolioError("The team membership could not be saved.")
    return _member_view(runtime, office_id, label, seated)


async def unseat(runtime: Any, office_id: str, label: str, member_npub: str) -> bool:
    """Take a seat back. The owner's seat stays."""
    team = await get_team(runtime, office_id, label)
    if not team or not member_npub or member_npub == team["owner_npub"]:
        return False
    return await (await _store(runtime)).remove_member(team_id(office_id, label), member_npub)


async def resolve_staff_membership(runtime: Any, office_id: str, row: dict[str, Any]) -> dict[str, Any]:
    """Fill npub and role from the crew membership when the staff row points at one."""
    out = dict(row)
    member_npub = str(out.get("member_npub") or out.get("npub") or "")
    team = str(out.get("team_id") or "")
    if team and member_npub:
        try:
            office, label = parse_team_id(team, home_npub=runtime.operator_npub())
        except FolioError:
            office, label = office_id, "crew"
        member = await get_member(runtime, office or office_id, label, member_npub)
        if member and member.get("status") == "active":
            out["npub"] = member["member_npub"]
            out["member_npub"] = member["member_npub"]
            out["team_id"] = member["team_id"]
            out["team_ref"] = member.get("team_ref") or ""
            out["membership_role"] = member.get("role") or ""
            out["capabilities"] = member.get("capabilities") or list(FOLIO_TEAM_POLICY.caps_for(str(member.get("role") or "")))
            if not out.get("role"):
                out["role"] = member.get("role") or ""
            return out
    if member_npub:
        out["npub"] = member_npub
        out.setdefault("member_npub", member_npub)
    out.setdefault("capabilities", list(FOLIO_TEAM_POLICY.caps_for(str(out.get("membership_role") or "staff"))))
    return out
