"""In-memory GroupStore stand-in for FolioSteward membership tests."""

from __future__ import annotations

import time
from typing import Any

from tollbooth.groups import DEFAULT_PAGE, page_bounds


class MemoryGroupStore:
    def __init__(self) -> None:
        self.groups: dict[str, dict[str, Any]] = {}
        self.members: dict[tuple[str, str], dict[str, Any]] = {}

    async def create(
        self, owner_npub: str, *, name: str, kind: str, envelope: str, expires_at: int, role: str,
        group_id: str = "",
    ) -> dict[str, Any]:
        now = int(time.time())
        self.groups[group_id] = {
            "group_id": group_id, "owner_npub": owner_npub, "kind": kind, "name": name, "created_at": now,
        }
        self.members[(group_id, owner_npub)] = {
            "group_id": group_id, "member_npub": owner_npub, "role": role, "status": "active",
            "invited_by": owner_npub, "expires_at": int(expires_at), "envelope": envelope,
        }
        return dict(self.groups[group_id])

    async def get(self, group_id: str) -> dict[str, Any] | None:
        row = self.groups.get(group_id)
        return dict(row) if row else None

    async def get_member(self, group_id: str, member_npub: str) -> dict[str, Any] | None:
        row = self.members.get((group_id, member_npub))
        return dict(row) if row else None

    async def list_for_member(self, member_npub: str, *, limit: int = DEFAULT_PAGE, offset: int = 0) -> dict[str, Any]:
        size, skip = page_bounds(limit, offset)
        now = int(time.time())
        rows = []
        for (group_id, npub), member in self.members.items():
            if npub != member_npub or member["status"] != "active" or member["expires_at"] <= now:
                continue
            group = self.groups[group_id]
            rows.append({**group, "role": member["role"]})
        rows.sort(key=lambda row: (row["created_at"], row["group_id"]))
        return {"groups": rows[skip : skip + size], "total": len(rows), "limit": size, "offset": skip}

    async def put_invite(
        self, group_id: str, member_npub: str, *, role: str, invited_by: str, expires_at: int,
    ) -> bool:
        current = self.members.get((group_id, member_npub))
        if current and current["status"] == "active" and current["expires_at"] > int(time.time()):
            return False
        self.members[(group_id, member_npub)] = {
            "group_id": group_id, "member_npub": member_npub, "role": role, "status": "invited",
            "invited_by": invited_by, "expires_at": int(expires_at), "envelope": "",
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
            }
            for row in self.members.values()
            if row["member_npub"] == member_npub and row["status"] == "invited"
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

    async def list_members(
        self, group_id: str, *, limit: int = DEFAULT_PAGE, offset: int = 0, status: str = "active",
    ) -> dict[str, Any]:
        size, skip = page_bounds(limit, offset)
        now = int(time.time())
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
