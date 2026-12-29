"""Connected services: who a family office's links name, and where they answer.

A link is a NIP-05 alias (what people remember) or an npub. The alias is
resolved with the SDK's NIP-05 resolver. A GoodEarth link names the GoodEarth
operator, and the DPYC community registry says where that operator's MCP
answers. A HomeData link names the home's agent: the npub the HomeData app
shows for its install.
"""

from __future__ import annotations

import asyncio

from tollbooth.nip05 import Nip05ResolutionError, resolve_nip05
from tollbooth.registry import DEFAULT_REGISTRY_URL, DPYCRegistry, RegistryError

from foliosteward_mcp.errors import FolioError
from foliosteward_mcp.goodearth import MCP_URL as GOODEARTH_MCP_URL
from foliosteward_mcp.validate import require_npub

_registry: DPYCRegistry | None = None


def _dpyc_registry() -> DPYCRegistry:
    global _registry
    if _registry is None:
        _registry = DPYCRegistry(DEFAULT_REGISTRY_URL)
    return _registry


async def resolve_npub(identity: str, *, field: str) -> str:
    """The npub a link names. An npub passes through; an alias is looked up."""
    text = (identity or "").strip()
    if text.lower().startswith("npub1"):
        return require_npub(text, field=field)
    try:
        return await asyncio.to_thread(resolve_nip05, text)
    except Nip05ResolutionError as exc:
        raise FolioError(f"{field}: {exc}") from None


async def goodearth_endpoint(link: str) -> str:
    """Where the linked GoodEarth operator's MCP answers. No link means the public GoodEarth."""
    if not link:
        return GOODEARTH_MCP_URL
    operator = await resolve_npub(link, field="goodearth_service")
    try:
        member = await _dpyc_registry().check_membership(operator)
    except RegistryError as exc:
        raise FolioError(f"goodearth_service is not an active DPYC operator: {exc}") from None
    urls = [str(s.get("url") or "") for s in member.get("services") or [] if isinstance(s, dict)]
    url = next((u for u in urls if u.startswith("https://") and u.endswith("/mcp")), "")
    if not url:
        raise FolioError("goodearth_service lists no MCP service in the DPYC registry.")
    return url

