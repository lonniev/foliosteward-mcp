"""FolioSteward as an ordinary client of TaskBooth.

Commissions for a folio ref are listed with ``list_tasks`` and its ``ref``
filter (TaskBooth PR #89). FolioSteward never posts a task itself; CommissionMarket
opens with the folio ref.
"""

from __future__ import annotations

from typing import Any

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
            limit = int(payload.get("limit") or 20)
            offset = int(payload.get("offset") or 0)
            page = rows[offset : offset + limit]
            return {"success": True, "tasks": page, "rows": page, "total": len(rows), "limit": limit, "offset": offset}
        return {"success": True}
