"""FolioSteward as an ordinary client of TaskBooth.

``commissions`` reads the caller's tasks with ``list_tasks``, and one of them with
``get_task``. FolioSteward never posts a task itself; CommissionMarket opens with
the folio ref.
"""

from __future__ import annotations

from typing import Any

from pynostr.key import PrivateKey
from tollbooth.mcp_client import service_client
from tollbooth.team_attestation import sign_team_attestation
from tollbooth.team_check import TeamAttestationCache, verify_team_capability
from tollbooth.teams import parse_team_handle

from foliosteward_mcp.peer import Peer, PeerError

MCP_URL = "https://taskbooth-mcp.fastmcp.app/mcp"
CONNECT_FIRST = (
    "Connect TaskBooth first: FolioSteward sends one Nostr message to approve listing commissions for this folio."
)
UNAVAILABLE = "TaskBooth is not available. Try later."


class TaskBoothError(PeerError):
    default_code = "taskbooth_unavailable"


class TaskBoothNotConnected(TaskBoothError):
    """This patron has no working connection to TaskBooth."""


TASKBOOTH = Peer(
    name="TaskBooth",
    mcp_url=MCP_URL,
    prefix="taskbooth_",
    connect_first=CONNECT_FIRST,
    reason="FolioSteward is asking to list TaskBooth commissions for a folio ref.",
    error=TaskBoothError,
    not_connected=TaskBoothNotConnected,
)


_TEAM_CACHE = TeamAttestationCache()


def team_cache() -> TeamAttestationCache:
    return _TEAM_CACHE


def reset_team_cache() -> None:
    global _TEAM_CACHE
    _TEAM_CACHE = TeamAttestationCache()


def task_team_ref(task: dict[str, Any]) -> str:
    return str(task.get("team_ref") or "").strip()


async def check_hosted_member(
    runtime: Any, team_ref: str, member_npub: str, *, capability: str = "view",
) -> dict[str, Any]:
    """Ask TaskBooth whether *member_npub* holds *capability* on its hosted team."""

    async def fetch(ref: str, member: str, nonce: str) -> dict[str, Any]:
        async with service_client(MCP_URL, nsec=runtime._get_nsec()) as client:
            result = await client.call_tool(
                "taskbooth_check_team_member",
                {"team_ref": ref, "member_npub": member, "nonce": nonce},
                raise_on_error=False,
            )
        if getattr(result, "is_error", False):
            raise TaskBoothError(UNAVAILABLE)
        data = result.structured_content or {}
        if not data and getattr(result, "data", None):
            data = result.data if isinstance(result.data, dict) else {}
        return data

    return await verify_team_capability(
        team_ref=team_ref,
        member_npub=member_npub,
        capability=capability,
        aud=runtime.operator_npub(),
        fetch=fetch,
        cache=_TEAM_CACHE,
        home_label="TaskBooth",
    )


def craftsman_npub(task: dict[str, Any]) -> str:
    for key in ("performer", "performer_npub", "claimed_by", "audience", "assignee"):
        value = str(task.get(key) or "").strip()
        if value.startswith("npub1"):
            return value
    return ""


class MemoryTaskBooth:
    """Test double. Unreachable mode raises the same clean error as live."""

    def __init__(self) -> None:
        self.connected: set[str] = set()
        self.unreachable = False
        self.tasks: list[dict[str, Any]] = []
        self.calls: list[tuple[str, str, dict[str, Any]]] = []
        self.members: dict[tuple[str, str], dict[str, Any]] = {}
        self.check_down = False
        self._key = PrivateKey()

    @property
    def operator_npub(self) -> str:
        return self._key.public_key.bech32()

    def host_member(self, team_id: str, member_npub: str, *, role: str = "member", caps: tuple[str, ...] = ("act", "view")) -> str:
        team_ref = f"{team_id}@{self.operator_npub}"
        self.members[(team_ref, member_npub)] = {"role": role, "caps": list(caps)}
        return team_ref

    async def check_member(self, team_ref: str, member_npub: str, nonce: str, aud: str = "") -> dict[str, Any]:
        if self.unreachable or self.check_down:
            raise TaskBoothError(UNAVAILABLE)
        self.calls.append(("", "check_team_member", {"team_ref": team_ref, "member_npub": member_npub, "nonce": nonce}))
        row = self.members.get((team_ref, member_npub))
        if row is None:
            return {"success": False, "error": "That npub is not a member of that team."}
        parse_team_handle(team_ref, home_npub=self.operator_npub)
        attestation = sign_team_attestation(
            self._key.nsec, team_ref=team_ref, member_npub=member_npub,
            role=str(row["role"]), caps=tuple(row["caps"]), aud=aud, nonce=nonce,
        )
        return {
            "success": True, "team_ref": team_ref, "member_npub": member_npub,
            "role": row["role"], "caps": list(row["caps"]), "aud": aud, "nonce": nonce,
            "attestation": attestation,
        }

    async def connect(self, npub: str) -> dict[str, Any]:
        if self.unreachable:
            raise TaskBoothError(UNAVAILABLE)
        return {"phrase": "folio-taskbooth-phrase", "relay": "wss://relay.example"}

    async def finish_connect(self, npub: str, phrase: str) -> None:
        if phrase != "folio-taskbooth-phrase":
            raise TaskBoothError("No reply was found yet.")
        self.connected.add(npub)

    async def is_connected(self, npub: str) -> bool:
        return npub in self.connected

    async def free(self, tool: str, args: dict[str, Any] | None = None) -> dict[str, Any]:
        if self.unreachable:
            raise TaskBoothError(UNAVAILABLE)
        self.calls.append(("", tool, dict(args or {})))
        return {"success": True, "service": "taskbooth-mcp"}

    async def call(self, npub: str, tool: str, args: dict[str, Any] | None = None) -> dict[str, Any]:
        if self.unreachable:
            raise TaskBoothError(UNAVAILABLE)
        if npub not in self.connected:
            raise TaskBoothNotConnected(CONNECT_FIRST)
        payload = dict(args or {})
        self.calls.append((npub, tool, payload))
        if tool == "list_tasks":
            ref = str(payload.get("ref") or "")
            rows = [dict(task) for task in self.tasks if not ref or ref in (task.get("refs") or [])]
            limit = int(payload.get("limit") or 0) or len(rows)
            offset = int(payload.get("offset") or 0)
            page = rows[offset : offset + limit]
            return {"success": True, "tasks": page, "rows": page, "total": len(rows), "limit": limit, "offset": offset}
        if tool == "get_task":
            for task in self.tasks:
                if task.get("task_id") == payload.get("task_id"):
                    return {"ok": True, "task": dict(task)}
            raise TaskBoothError("No such task.", code="taskbooth_refused")
        return {"success": True}
