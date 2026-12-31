"""Connected services: who a family office's links name, and where they answer.

A link is a NIP-05 alias (what people remember) or an npub. The alias is
resolved with the SDK's NIP-05 resolver. A GoodEarth link names the GoodEarth
operator, and the DPYC community registry says where that operator's MCP
answers. A HomeData link names the home's agent: the npub the HomeData app
shows for its install.
"""

from __future__ import annotations

import asyncio
import json
import logging
import time
from typing import Any

import httpx
from tollbooth.nip05 import Nip05ResolutionError, resolve_nip05
from tollbooth.npub import npub_to_hex
from tollbooth.registry import DEFAULT_REGISTRY_URL, DPYCRegistry, RegistryError

from foliosteward_mcp.errors import FolioError
from foliosteward_mcp.goodearth import MCP_URL as GOODEARTH_MCP_URL
from foliosteward_mcp.homedata import MISMATCH
from foliosteward_mcp.validate import require_npub

logger = logging.getLogger(__name__)

#: Relays FolioSteward asks when looking up a HomeData agent. The live set is
#: the union of these, the NIP-05 document, and the agent's kind 10002 list.
BOOTSTRAP_RELAYS = (
    "wss://relay.tollbooth-dpyc.org",
    "wss://relay.primal.net",
    "wss://offchain.pub",
    "wss://nos.lol",
    "wss://relay.damus.io",
)
_RELAY_TIMEOUT = 6.0
_KIND0_LOOKBACK = 14 * 24 * 3600
_agent_lookup: Any = None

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


def configure_agent_lookup(lookup: Any) -> None:
    """Tests inject a fake relay directory. Live code leaves this unset."""
    global _agent_lookup
    _agent_lookup = lookup


def _union(*groups: list[str] | tuple[str, ...]) -> list[str]:
    seen: list[str] = []
    for group in groups:
        for item in group:
            url = str(item or "").strip()
            if url.startswith("wss://") and url not in seen:
                seen.append(url)
    return seen


def _nip05_document(address: str) -> dict[str, Any]:
    name, _, domain = address.strip().lower().partition("@")
    if not name or not domain:
        return {}
    url = f"https://{domain}/.well-known/nostr.json"
    try:
        answer = httpx.get(url, params={"name": name}, timeout=5.0, follow_redirects=False)
        answer.raise_for_status()
        body = answer.json()
    except (httpx.HTTPError, ValueError):
        return {}
    return body if isinstance(body, dict) else {}


def _query_relay(relay: str, filt: dict[str, Any]) -> list[dict[str, Any]]:
    import websocket

    found: list[dict[str, Any]] = []
    try:
        ws = websocket.create_connection(relay, timeout=_RELAY_TIMEOUT)
    except Exception as exc:  # noqa: BLE001
        logger.info("relay %s: %s", relay, type(exc).__name__)
        return found
    sub = "folio-hd"
    try:
        ws.send(json.dumps(["REQ", sub, filt]))
        deadline = time.time() + _RELAY_TIMEOUT
        while time.time() < deadline:
            try:
                frame = json.loads(ws.recv())
            except Exception:  # noqa: BLE001
                break
            if not isinstance(frame, list) or len(frame) < 2 or frame[1] != sub:
                continue
            if frame[0] in ("EOSE", "CLOSED"):
                break
            if frame[0] == "EVENT" and len(frame) >= 3 and isinstance(frame[2], dict):
                found.append(frame[2])
    finally:
        ws.close()
    return found


async def _fanout(relays: list[str], filt: dict[str, Any]) -> list[dict[str, Any]]:
    if not relays:
        return []
    pages = await asyncio.gather(*[asyncio.to_thread(_query_relay, relay, filt) for relay in relays])
    events: dict[str, dict[str, Any]] = {}
    for page in pages:
        for event in page:
            events.setdefault(str(event.get("id") or id(event)), event)
    return list(events.values())


def _profile_nip05(event: dict[str, Any]) -> str:
    try:
        body = json.loads(str(event.get("content") or "") or "{}")
    except json.JSONDecodeError:
        return ""
    return str(body.get("nip05") or "").strip().lower() if isinstance(body, dict) else ""


def _relays_from_10002(events: list[dict[str, Any]], pubkey: str) -> list[str]:
    newest = None
    for event in events:
        if event.get("kind") != 10002 or str(event.get("pubkey") or "") != pubkey:
            continue
        if newest is None or int(event.get("created_at") or 0) >= int(newest.get("created_at") or 0):
            newest = event
    if not newest:
        return []
    return [str(tag[1]) for tag in newest.get("tags") or [] if isinstance(tag, list) and len(tag) >= 2 and tag[0] == "r"]


async def resolve_homedata_agent(identity: str) -> dict[str, Any]:
    """Current HomeData agent key, NIP-05 registry key, and the relay union.

    An alias is resolved from NIP-05, then kind 0 profiles on the union of
    NIP-05 relays, bootstrap relays, and the agent's advertised relays are
    read. The newest profile that claims the alias is the current key. When
    that key is not the NIP-05 registry key, ``mismatch`` is true.
    """
    if _agent_lookup is not None:
        return await _agent_lookup(identity)
    text = (identity or "").strip()
    alias = ""
    registry_npub = ""
    nip05_relays: list[str] = []
    if text.lower().startswith("npub1"):
        current = require_npub(text, field="homedata_agent")
        registry_npub = current
    else:
        alias = text.lower()
        registry_npub = await resolve_npub(text, field="homedata_agent")
        current = registry_npub
        document = await asyncio.to_thread(_nip05_document, alias)
        hex_key = str((document.get("names") or {}).get(alias.split("@", 1)[0]) or "")
        relays_map = document.get("relays") or {}
        if hex_key and isinstance(relays_map, dict):
            nip05_relays = [str(item) for item in relays_map.get(hex_key) or [] if item]
    relays = _union(nip05_relays, BOOTSTRAP_RELAYS)
    mismatch = False
    if alias:
        since = int(time.time()) - _KIND0_LOOKBACK
        profiles = await _fanout(relays, {"kinds": [0], "since": since, "limit": 400})
        claimed = [
            event for event in profiles
            if _profile_nip05(event) == alias and str(event.get("pubkey") or "")
        ]
        if claimed:
            newest = max(claimed, key=lambda event: int(event.get("created_at") or 0))
            from pynostr.key import PublicKey

            live = PublicKey(bytes.fromhex(str(newest["pubkey"]))).bech32()
            if live != registry_npub:
                mismatch = True
                current = live
    hex_current = npub_to_hex(current)
    advertised = _relays_from_10002(
        await _fanout(relays, {"kinds": [10002], "authors": [hex_current]}),
        hex_current,
    )
    relays = _union(relays, advertised)
    return {
        "npub": current,
        "alias": alias,
        "registry_npub": registry_npub,
        "mismatch": mismatch,
        "relays": relays,
        "error": MISMATCH if mismatch else "",
    }


async def peer_proven(client: Any, npub: str) -> bool:
    probe = getattr(client, "is_proven", None) or client.is_connected
    return bool(await probe(npub))

