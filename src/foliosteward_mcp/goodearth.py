"""FolioSteward as an ordinary client of the GoodEarth MCP.

GoodEarth's published tools are the contract. A patron proves their npub into
an OAuth holder, then calls name only the npub. Holder tokens stay in the SDK
patron session vault. MCP calls use ``tollbooth.mcp_client``.
"""

from __future__ import annotations

import asyncio
import base64
import hashlib
import logging
import secrets
import time
from collections import defaultdict
from collections.abc import Awaitable, Callable
from dataclasses import asdict, dataclass, field
from typing import Any
from urllib.parse import parse_qs, urlparse

import httpx
from tollbooth.mcp_client import ANONYMOUS_BEARER, service_client

from foliosteward_mcp.errors import FolioError

logger = logging.getLogger(__name__)

BASE_URL = "https://goodearth-mcp.fastmcp.app"
MCP_URL = f"{BASE_URL}/mcp"
TOOL_PREFIX = "goodearth_"
REDIRECT_URI = "https://foliosteward.tollbooth-dpyc.com/"
_TIMEOUT = 30.0
_EARLY_SECONDS = 60
CONNECT_FIRST = (
    "Connect GoodEarth first: FolioSteward sends one Nostr message to approve saving a plot."
)


class GoodEarthError(FolioError):
    """GoodEarth could not answer. Never carries a token."""

    def __init__(self, message: str, *, code: str = "goodearth_unavailable") -> None:
        super().__init__(message)
        self.code = code


class GoodEarthNotConnected(GoodEarthError):
    """This patron has no working connection to GoodEarth."""


@dataclass(frozen=True)
class Tokens:
    client_id: str = field(repr=False)
    access_token: str = field(repr=False)
    refresh_token: str = field(repr=False)
    expires_at: float = 0.0

    def stored(self) -> dict[str, str]:
        return {k: str(v) for k, v in asdict(self).items()}

    @staticmethod
    def from_stored(creds: dict[str, str] | None) -> Tokens | None:
        if not creds or not all(creds.get(k) for k in ("client_id", "access_token", "refresh_token")):
            return None
        try:
            expires_at = float(creds.get("expires_at") or 0)
        except ValueError:
            expires_at = 0.0
        return Tokens(creds["client_id"], creds["access_token"], creds["refresh_token"], expires_at)


def _pkce() -> tuple[str, str]:
    verifier = secrets.token_urlsafe(48)
    digest = hashlib.sha256(verifier.encode()).digest()
    return verifier, base64.urlsafe_b64encode(digest).rstrip(b"=").decode()


async def _connect_holder(http: httpx.AsyncClient) -> Tokens:
    reg = await http.post(f"{BASE_URL}/register", json={
        "client_name": "FolioSteward",
        "redirect_uris": [REDIRECT_URI],
        "grant_types": ["authorization_code", "refresh_token"],
        "response_types": ["code"],
        "token_endpoint_auth_method": "none",
    })
    if not reg.is_success:
        raise GoodEarthError(f"GoodEarth would not register this connection (HTTP {reg.status_code}).")
    client_id = reg.json()["client_id"]
    verifier, challenge = _pkce()
    state = secrets.token_urlsafe(16)
    auth = await http.get(f"{BASE_URL}/authorize", headers={"Accept": "application/json"}, params={
        "response_type": "code",
        "client_id": client_id,
        "redirect_uri": REDIRECT_URI,
        "state": state,
        "code_challenge": challenge,
        "code_challenge_method": "S256",
        "resource": MCP_URL,
    })
    if not auth.is_success:
        raise GoodEarthError(f"GoodEarth would not connect (HTTP {auth.status_code}).")
    issued = parse_qs(urlparse(auth.json().get("redirect_uri", "")).query)
    code = (issued.get("code") or [""])[0]
    if not code or (issued.get("state") or [""])[0] != state:
        raise GoodEarthError("GoodEarth's reply did not match this connection.")
    return await _token(http, client_id, {
        "grant_type": "authorization_code",
        "code": code,
        "redirect_uri": REDIRECT_URI,
        "code_verifier": verifier,
    })


async def _token(http: httpx.AsyncClient, client_id: str, form: dict[str, str]) -> Tokens:
    answer = await http.post(f"{BASE_URL}/token", data={**form, "client_id": client_id, "resource": MCP_URL})
    if answer.status_code in (400, 401):
        raise GoodEarthNotConnected(CONNECT_FIRST)
    if not answer.is_success:
        raise GoodEarthError(f"GoodEarth returned HTTP {answer.status_code}.")
    body = answer.json()
    return Tokens(
        client_id,
        body["access_token"],
        body["refresh_token"],
        time.time() + float(body.get("expires_in") or 3600),
    )


async def _post_tool(access_token: str, tool: str, args: dict[str, Any]) -> dict[str, Any]:
    from fastmcp import Client

    auth = access_token or ANONYMOUS_BEARER
    try:
        # service_client covers the anonymous/NIP-98 path; a holder token is
        # the patron's OAuth access token, which FastMCP Client accepts as auth.
        client_cm = Client(MCP_URL, auth=auth) if access_token else service_client(MCP_URL)
        async with client_cm as client:
            result = await client.call_tool(f"{TOOL_PREFIX}{tool}", args, raise_on_error=False)
    except Exception as exc:  # noqa: BLE001
        logger.warning("GoodEarth call %s failed: %s", tool, type(exc).__name__)
        raise GoodEarthError("GoodEarth could not be reached. Try again shortly.") from None
    data = result.structured_content or {}
    if not data and getattr(result, "data", None):
        data = result.data if isinstance(result.data, dict) else {}
    return data


class GoodEarth:
    """Each patron's connection to GoodEarth, and calls made through it."""

    def __init__(
        self,
        load: Callable[[str], Awaitable[dict[str, str] | None]],
        store: Callable[[str, dict[str, str]], Awaitable[bool]],
    ) -> None:
        self._load = load
        self._store = store
        self._locks: dict[str, asyncio.Lock] = defaultdict(asyncio.Lock)

    async def _keep(self, npub: str, tokens: Tokens) -> Tokens:
        if not await self._store(npub, tokens.stored()):
            raise GoodEarthError("Your GoodEarth connection could not be saved. Try again shortly.")
        return tokens

    async def _tokens(self, npub: str, *, renew: bool = False) -> Tokens:
        async with self._locks[npub]:
            tokens = Tokens.from_stored(await self._load(npub))
            if tokens is None:
                raise GoodEarthNotConnected(CONNECT_FIRST)
            if not renew and tokens.expires_at > time.time() + _EARLY_SECONDS:
                return tokens
            async with httpx.AsyncClient(timeout=_TIMEOUT) as http:
                try:
                    fresh = await _token(http, tokens.client_id, {
                        "grant_type": "refresh_token", "refresh_token": tokens.refresh_token,
                    })
                except httpx.HTTPError:
                    raise GoodEarthError("GoodEarth could not be reached. Try again shortly.") from None
            return await self._keep(npub, fresh)

    async def _tool(self, tokens: Tokens, tool: str, args: dict[str, Any]) -> dict[str, Any]:
        try:
            return await _post_tool(tokens.access_token, tool, args)
        except GoodEarthError:
            raise
        except Exception as exc:  # noqa: BLE001
            logger.warning("GoodEarth call %s failed: %s", tool, type(exc).__name__)
            raise GoodEarthError("GoodEarth could not be reached. Try again shortly.") from None

    async def _new_holder(self, npub: str) -> Tokens:
        async with httpx.AsyncClient(timeout=_TIMEOUT) as http:
            try:
                tokens = await _connect_holder(http)
            except httpx.HTTPError:
                raise GoodEarthError("GoodEarth could not be reached. Try again shortly.") from None
        return await self._keep(npub, tokens)

    async def connect(self, npub: str) -> dict[str, Any]:
        async with self._locks[npub]:
            if Tokens.from_stored(await self._load(npub)) is None:
                await self._new_holder(npub)
        try:
            tokens = await self._tokens(npub)
            answer = await self._tool(tokens, "request_npub_proof", {
                "patron_npub": npub,
                "reason": "FolioSteward is asking to save a GoodEarth plot from this property boundary.",
            })
        except GoodEarthNotConnected:
            async with self._locks[npub]:
                tokens = await self._new_holder(npub)
            answer = await self._tool(tokens, "request_npub_proof", {
                "patron_npub": npub,
                "reason": "FolioSteward is asking to save a GoodEarth plot from this property boundary.",
            })
        if not answer.get("nonce"):
            raise GoodEarthError(str(answer.get("error") or answer.get("message") or "GoodEarth sent no message."))
        return {"phrase": answer["nonce"], "relay": answer.get("rendezvous_relay", "")}

    async def finish_connect(self, npub: str, phrase: str) -> None:
        answer = await self._tool(await self._tokens(npub), "receive_npub_proof", {
            "patron_npub": npub, "nonce": phrase,
        })
        if answer.get("success") is False or answer.get("error"):
            raise GoodEarthError(str(answer.get("error") or "No reply was found yet."))

    async def call(self, npub: str, tool: str, args: dict[str, Any] | None = None) -> dict[str, Any]:
        merged = {"npub": npub, **(args or {})}
        tokens = await self._tokens(npub)
        try:
            answer = await self._tool(tokens, tool, merged)
        except GoodEarthNotConnected:
            answer = await self._tool(await self._tokens(npub, renew=True), tool, merged)
        if answer.get("error_code") == "proof_required":
            raise GoodEarthNotConnected(CONNECT_FIRST)
        if answer.get("success") is False:
            code = str(answer.get("error_code") or "goodearth_refused")
            raise GoodEarthError(str(answer.get("error") or "GoodEarth refused that request."), code=code)
        return answer


class MemoryGoodEarth:
    """Test double. Unreachable mode raises the same clean error as live."""

    def __init__(self) -> None:
        self.connected: set[str] = set()
        self.unreachable = False
        self.unfunded = False
        self.plots: list[dict[str, Any]] = []
        self.calls: list[tuple[str, str, dict[str, Any]]] = []
        self.parcel: dict[str, Any] | None = None

    async def connect(self, npub: str) -> dict[str, Any]:
        if self.unreachable:
            raise GoodEarthError("GoodEarth could not be reached. Try again shortly.")
        return {"phrase": "folio-plot-phrase", "relay": "wss://relay.example"}

    async def finish_connect(self, npub: str, phrase: str) -> None:
        if phrase != "folio-plot-phrase":
            raise GoodEarthError("No reply was found yet.")
        self.connected.add(npub)

    async def call(self, npub: str, tool: str, args: dict[str, Any] | None = None) -> dict[str, Any]:
        if self.unreachable:
            raise GoodEarthError("GoodEarth could not be reached. Try again shortly.")
        if npub not in self.connected:
            raise GoodEarthNotConnected(CONNECT_FIRST)
        payload = dict(args or {})
        self.calls.append((npub, tool, payload))
        if self.unfunded:
            raise GoodEarthError("Insufficient balance.", code="insufficient_balance")
        if tool == "parcel_outline":
            if self.parcel is None:
                return {
                    "success": True, "status": "not_found", "message": "No public parcel matched.",
                    "total": 0, "limit": int(payload.get("page_size") or 20), "offset": 0, "rows": [],
                }
            row = dict(self.parcel)
            text = " ".join(str(payload.get(key) or "") for key in ("description", "parcel_id", "address")).upper()
            hay = f"{row.get('parcel_id', '')} {row.get('record_id', '')} {row.get('address', '')}".upper()
            if text and not any(bit and bit in hay for bit in text.replace(",", " ").split()):
                return {
                    "success": True, "status": "not_found", "message": "No public parcel matched.",
                    "total": 0, "limit": int(payload.get("page_size") or 20), "offset": 0, "rows": [],
                }
            size = int(payload.get("page_size") or 20)
            page = int(payload.get("page") or 0)
            return {
                "success": True, "status": "ok", "message": "One public parcel matches.",
                "total": 1, "limit": size, "offset": page * size, "page": page, "page_size": size,
                "rows": [row],
            }
        if tool == "block_save":
            payload = args or {}
            plot_id = payload.get("block") or f"blk-{len(self.plots) + 1}"
            row = {
                "block_id": plot_id,
                "name": payload.get("name"),
                "geometry": payload.get("geometry"),
            }
            self.plots.append(row)
            return {"success": True, "block": row, "block_id": plot_id}
        return {"success": True}
