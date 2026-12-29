"""FolioSteward as an ordinary client of Purser.

Purser sponsors a person's Tollbooth tool use. FolioSteward reads that
sponsorship and never moves sats.
"""

from __future__ import annotations

from typing import Any

from foliosteward_mcp.peer import Peer, PeerError

MCP_URL = "https://purser-mcp.fastmcp.app/mcp"
SITE_URL = "https://purser.tollbooth-dpyc.com"
CONNECT_FIRST = (
    "Connect Purser first: FolioSteward sends one Nostr message to approve reading a member's sponsorship."
)
UNAVAILABLE = "Purser is not available. Try later."


class PurserError(PeerError):
    default_code = "purser_unavailable"


class PurserNotConnected(PurserError):
    """This patron has no working connection to Purser."""


PURSER = Peer(
    name="Purser",
    mcp_url=MCP_URL,
    prefix="purser_",
    connect_first=CONNECT_FIRST,
    reason="FolioSteward is asking to read Purser sponsorship for a team member.",
    error=PurserError,
    not_connected=PurserNotConnected,
)


def fund_href(npub: str) -> str:
    return f"{SITE_URL}/people?open={npub.strip()}"


def sponsorship_from_orgs(orgs: list[dict[str, Any]], member_npub: str) -> dict[str, Any]:
    """Pick the first Organization that lists this npub as a sponsored member."""
    for org in orgs:
        members = org.get("members") or []
        for member in members:
            npub = str(member.get("staff_npub") or member.get("npub") or "")
            if npub == member_npub:
                return {
                    "sponsored": True,
                    "org_id": str(org.get("org_id") or org.get("id") or ""),
                    "org_name": str(org.get("name") or ""),
                    "label": str(member.get("label") or ""),
                    "projects": [
                        str(p.get("name") or p.get("project_id") or "")
                        for p in (org.get("projects") or [])
                        if isinstance(p, dict)
                    ],
                }
    return {"sponsored": False, "org_id": "", "org_name": "", "label": "", "projects": []}


class MemoryPurser:
    """Test double. Unreachable mode raises the same clean error as live."""

    def __init__(self) -> None:
        self.connected: set[str] = set()
        self.unreachable = False
        self.orgs: list[dict[str, Any]] = []
        self.calls: list[tuple[str, str, dict[str, Any]]] = []

    async def connect(self, npub: str) -> dict[str, Any]:
        if self.unreachable:
            raise PurserError(UNAVAILABLE)
        return {"phrase": "folio-purser-phrase", "relay": "wss://relay.example"}

    async def finish_connect(self, npub: str, phrase: str) -> None:
        if phrase != "folio-purser-phrase":
            raise PurserError("No reply was found yet.")
        self.connected.add(npub)

    async def is_connected(self, npub: str) -> bool:
        return npub in self.connected

    async def free(self, tool: str, args: dict[str, Any] | None = None) -> dict[str, Any]:
        if self.unreachable:
            raise PurserError(UNAVAILABLE)
        self.calls.append(("", tool, dict(args or {})))
        return {"success": True, "service": "purser-mcp"}

    async def call(self, npub: str, tool: str, args: dict[str, Any] | None = None) -> dict[str, Any]:
        if self.unreachable:
            raise PurserError(UNAVAILABLE)
        if npub not in self.connected:
            raise PurserNotConnected(CONNECT_FIRST)
        payload = dict(args or {})
        self.calls.append((npub, tool, payload))
        if tool == "list_organizations":
            return {"ok": True, "success": True, "organizations": [{"org_id": o.get("org_id"), "name": o.get("name")} for o in self.orgs]}
        if tool == "get_organization":
            org_id = str(payload.get("org_id") or "")
            for org in self.orgs:
                if str(org.get("org_id") or "") == org_id:
                    return {"ok": True, "success": True, **org}
            raise PurserError("No Organization answers to that id.", code="purser_refused")
        return {"success": True}
