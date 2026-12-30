"""In-memory team store stand-in for FolioSteward membership tests."""

from __future__ import annotations

from typing import Any

from tollbooth.clock import now_int
from tollbooth.teams import DEFAULT_PAGE, page_bounds


class MemoryGroupStore:
    def __init__(self) -> None:
        self.groups: dict[str, dict[str, Any]] = {}
        self.members: dict[tuple[str, str], dict[str, Any]] = {}
        self.checkers: dict[str, set[str]] = {}

    async def create(
        self, owner_npub: str, *, name: str, kind: str, envelope: str, expires_at: int, role: str,
        group_id: str = "", parent_id: str = "",
    ) -> dict[str, Any]:
        now = now_int()
        self.groups[group_id] = {
            "group_id": group_id, "team_id": group_id, "owner_npub": owner_npub, "kind": kind,
            "name": name, "created_at": now, "parent_id": parent_id or "",
        }
        self.members[(group_id, owner_npub)] = {
            "group_id": group_id, "member_npub": owner_npub, "role": role, "status": "active",
            "invited_by": owner_npub, "expires_at": int(expires_at), "envelope": envelope,
            "custodian_npub": "", "membership_ttl": 0,
        }
        return dict(self.groups[group_id])

    async def get(self, group_id: str) -> dict[str, Any] | None:
        row = self.groups.get(group_id)
        return dict(row) if row else None

    async def get_member(self, group_id: str, member_npub: str) -> dict[str, Any] | None:
        row = self.members.get((group_id, member_npub))
        return dict(row) if row else None

    async def list_for_member(
        self, member_npub: str, *, limit: int = DEFAULT_PAGE, offset: int = 0, kind: str = "",
    ) -> dict[str, Any]:
        size, skip = page_bounds(limit, offset)
        now = now_int()
        rows = []
        for (group_id, npub), member in self.members.items():
            if npub != member_npub or member["status"] != "active" or member["expires_at"] <= now:
                continue
            group = self.groups[group_id]
            if kind and group.get("kind") != kind:
                continue
            rows.append({**group, "role": member["role"]})
        rows.sort(key=lambda row: (row["created_at"], row["group_id"]))
        return {"groups": rows[skip : skip + size], "total": len(rows), "limit": size, "offset": skip}

    async def put_invite(
        self, group_id: str, member_npub: str, *, role: str, invited_by: str, expires_at: int,
        custodian_npub: str = "", membership_ttl: int = 0,
    ) -> bool:
        current = self.members.get((group_id, member_npub))
        if current and current["status"] == "active" and current["expires_at"] > now_int():
            return False
        self.members[(group_id, member_npub)] = {
            "group_id": group_id, "member_npub": member_npub, "role": role, "status": "invited",
            "invited_by": invited_by, "expires_at": int(expires_at), "envelope": "",
            "custodian_npub": custodian_npub or "", "membership_ttl": int(membership_ttl),
        }
        return True

    async def list_invites_for(self, member_npub: str, *, limit: int = 20, offset: int = 0) -> dict[str, Any]:
        size, skip = page_bounds(limit, offset)
        rows = [
            {
                "group_id": row["group_id"],
                "role": row["role"],
                "status": row["status"],
                "invited_by": row["invited_by"],
                "expires_at": row["expires_at"],
                "owner_npub": self.groups[row["group_id"]]["owner_npub"],
                "custodian_npub": row.get("custodian_npub") or "",
                "member_npub": row["member_npub"],
            }
            for row in self.members.values()
            if row["status"] == "invited" and (
                row["member_npub"] == member_npub or row.get("custodian_npub") == member_npub
            )
        ]
        rows.sort(key=lambda row: row["group_id"])
        return {"invites": rows[skip : skip + size], "total": len(rows), "limit": size, "offset": skip}

    async def activate(self, group_id: str, member_npub: str, *, envelope: str, expires_at: int) -> bool:
        row = self.members.get((group_id, member_npub))
        if row is None or row["status"] != "invited":
            return False
        row["status"] = "active"
        row["envelope"] = envelope
        row["expires_at"] = int(expires_at)
        return True

    async def update_member(
        self, group_id: str, member_npub: str, *, role: str, envelope: str, expires_at: int,
    ) -> bool:
        row = self.members.get((group_id, member_npub))
        if row is None or row["status"] != "active":
            return False
        row["role"] = role
        row["envelope"] = envelope
        row["expires_at"] = int(expires_at)
        return True

    async def list_members(
        self, group_id: str, *, limit: int = DEFAULT_PAGE, offset: int = 0, status: str = "active",
    ) -> dict[str, Any]:
        size, skip = page_bounds(limit, offset)
        now = now_int()
        rows = []
        for (gid, _npub), member in self.members.items():
            if gid != group_id or member["status"] != status:
                continue
            if status == "active" and member["expires_at"] <= now:
                continue
            rows.append({
                "member_npub": member["member_npub"],
                "role": member["role"],
                "status": member["status"],
                "invited_by": member["invited_by"],
                "expires_at": member["expires_at"],
            })
        rows.sort(key=lambda row: row["member_npub"])
        return {"members": rows[skip : skip + size], "total": len(rows), "limit": size, "offset": skip}

    async def remove_member(self, group_id: str, member_npub: str) -> bool:
        return self.members.pop((group_id, member_npub), None) is not None

    async def drop_invite(self, group_id: str, member_npub: str) -> bool:
        row = self.members.get((group_id, member_npub))
        if row is None or row["status"] != "invited":
            return False
        del self.members[(group_id, member_npub)]
        return True

    async def set_owner(self, group_id: str, owner_npub: str) -> bool:
        row = self.groups.get(group_id)
        if row is None:
            return False
        row["owner_npub"] = owner_npub
        return True

    async def list_owned(self, owner_npub: str) -> list[dict[str, Any]]:
        return [dict(row) for row in self.groups.values() if row["owner_npub"] == owner_npub]

    async def count_active(self, group_id: str) -> int:
        now = now_int()
        return sum(
            1 for (gid, _npub), member in self.members.items()
            if gid == group_id and member["status"] == "active" and member["expires_at"] > now
        )

    async def add_checker(self, group_id: str, operator_npub: str) -> bool:
        self.checkers.setdefault(group_id, set()).add(operator_npub)
        return True

    async def remove_checker(self, group_id: str, operator_npub: str) -> bool:
        found = operator_npub in self.checkers.get(group_id, set())
        self.checkers.get(group_id, set()).discard(operator_npub)
        return found

    async def has_checker(self, group_id: str, operator_npub: str) -> bool:
        return operator_npub in self.checkers.get(group_id, set())

    async def list_checkers(self, group_id: str, *, limit: int = DEFAULT_PAGE, offset: int = 0) -> dict[str, Any]:
        size, skip = page_bounds(limit, offset)
        rows = sorted(self.checkers.get(group_id, set()))
        return {"checkers": rows[skip : skip + size], "total": len(rows), "limit": size, "offset": skip}

    async def dissolve(self, group_id: str) -> bool:
        if group_id not in self.groups:
            return False
        del self.groups[group_id]
        self.checkers.pop(group_id, None)
        for key in [key for key in self.members if key[0] == group_id]:
            del self.members[key]
        return True
