"""FolioSteward as an ordinary client of a peer Tollbooth MCP.

GoodEarth, FieldData and HomeData publish their tools as the contract. A
patron proves their npub into an OAuth holder at the peer, then each call names
only the npub and the peer bills that npub. Holder tokens stay in the SDK
patron session vault. Free tools are called with no identity at all.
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
from typing import Any, ClassVar
from urllib.parse import parse_qs, urlparse

import httpx
from tollbooth.mcp_client import service_client

from foliosteward_mcp.errors import FolioError

logger = logging.getLogger(__name__)

REDIRECT_URI = "https://foliosteward.tollbooth-dpyc.com/"
_TIMEOUT = 30.0
_EARLY_SECONDS = 60

Load = Callable[[str], Awaitable[dict[str, str] | None]]
Store = Callable[[str, dict[str, str]], Awaitable[bool]]


PHRASE_PENDING = "HomeData has not confirmed that phrase yet. Reply in your Nostr client, then choose Done."
PHRASE_EXPIRED = "That HomeData phrase has expired. Connect again."
RELAY_DOWN = "The HomeData relay could not be reached. Try again shortly."
PROOF_MISSING = "HomeData did not keep that connection. Connect again."


def finish_reason(answer: dict[str, Any] | None = None, error: str = "") -> str:
    """Short readable reason a peer connect did not persist."""
    payload = answer or {}
    text = str(error or payload.get("error") or payload.get("message") or payload.get("reason") or "")
    code = str(payload.get("error_code") or payload.get("status") or "").lower()
    lower = text.lower()
    if "expir" in lower or "expir" in code:
        return PHRASE_EXPIRED
    if any(bit in lower for bit in ("no reply", "not found", "nonce", "pending", "not confirmed")):
        return PHRASE_PENDING
    if any(bit in lower for bit in ("unreachable", "could not be reached", "timed out", "relay down")):
        return RELAY_DOWN
    if text and not text.lstrip().startswith(("{", "[")):
        return text
    return PHRASE_PENDING


class PeerError(FolioError):
    """A peer could not answer. Never carries a token."""

    default_code: ClassVar[str] = "peer_unavailable"

    def __init__(self, message: str, *, code: str = "") -> None:
        super().__init__(message)
        self.code = code or self.default_code


@dataclass(frozen=True)
class Peer:
    """One peer MCP: where it is, how its tools are named, and its errors."""

    name: str
    mcp_url: str
    prefix: str
    connect_first: str
    reason: str
    error: type[PeerError]
    not_connected: type[PeerError]

    @property
    def base_url(self) -> str:
        return self.mcp_url.removesuffix("/mcp")

    @property
    def unreachable(self) -> str:
        return f"{self.name} could not be reached. Try again shortly."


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


async def _token(peer: Peer, http: httpx.AsyncClient, client_id: str, form: dict[str, str]) -> Tokens:
    answer = await http.post(f"{peer.base_url}/token", data={**form, "client_id": client_id, "resource": peer.mcp_url})
    if answer.status_code in (400, 401):
        raise peer.not_connected(peer.connect_first)
    if not answer.is_success:
        raise peer.error(f"{peer.name} returned HTTP {answer.status_code}.")
    body = answer.json()
    return Tokens(
        client_id,
        body["access_token"],
        body["refresh_token"],
        time.time() + float(body.get("expires_in") or 3600),
    )


async def _connect_holder(peer: Peer, http: httpx.AsyncClient) -> Tokens:
    reg = await http.post(f"{peer.base_url}/register", json={
        "client_name": "FolioSteward",
        "redirect_uris": [REDIRECT_URI],
        "grant_types": ["authorization_code", "refresh_token"],
        "response_types": ["code"],
        "token_endpoint_auth_method": "none",
    })
    if not reg.is_success:
        raise peer.error(f"{peer.name} would not register this connection (HTTP {reg.status_code}).")
    client_id = reg.json()["client_id"]
    verifier, challenge = _pkce()
    state = secrets.token_urlsafe(16)
    auth = await http.get(f"{peer.base_url}/authorize", headers={"Accept": "application/json"}, params={
        "response_type": "code",
        "client_id": client_id,
        "redirect_uri": REDIRECT_URI,
        "state": state,
        "code_challenge": challenge,
        "code_challenge_method": "S256",
        "resource": peer.mcp_url,
    })
    if not auth.is_success:
        raise peer.error(f"{peer.name} would not connect (HTTP {auth.status_code}).")
    issued = parse_qs(urlparse(auth.json().get("redirect_uri", "")).query)
    code = (issued.get("code") or [""])[0]
    if not code or (issued.get("state") or [""])[0] != state:
        raise peer.error(f"{peer.name}'s reply did not match this connection.")
    return await _token(peer, http, client_id, {
        "grant_type": "authorization_code",
        "code": code,
        "redirect_uri": REDIRECT_URI,
        "code_verifier": verifier,
    })


def _error_text(result: Any) -> str:
    texts = [getattr(block, "text", "") for block in getattr(result, "content", None) or []]
    return " ".join(t for t in texts if t).strip()


async def post_tool(peer: Peer, access_token: str, tool: str, args: dict[str, Any]) -> dict[str, Any]:
    """Call one peer tool, as a proven holder when given a token, else anonymously."""
    from fastmcp import Client

    try:
        client_cm = Client(peer.mcp_url, auth=access_token) if access_token else service_client(peer.mcp_url)
        async with client_cm as client:
            result = await client.call_tool(f"{peer.prefix}{tool}", args, raise_on_error=False)
    except httpx.HTTPStatusError as exc:
        if exc.response.status_code == 401:
            raise peer.not_connected(peer.connect_first) from None
        logger.warning("%s call %s failed: HTTP %s", peer.name, tool, exc.response.status_code)
        raise peer.error(peer.unreachable) from None
    except Exception as exc:  # noqa: BLE001
        logger.warning("%s call %s failed: %s", peer.name, tool, type(exc).__name__)
        raise peer.error(peer.unreachable) from None
    if getattr(result, "is_error", False):
        raise peer.error(_error_text(result)[:300] or f"{peer.name} refused that request.",
                         code=f"{peer.prefix}refused")
    data = result.structured_content or {}
    if not data and getattr(result, "data", None):
        data = result.data if isinstance(result.data, dict) else {}
    return data


class PeerMcp:
    """Each patron's connection to one peer, and calls made through it."""

    def __init__(self, peer: Peer, load: Load, store: Store) -> None:
        self.peer = peer
        self._load = load
        self._store = store
        self._locks: dict[str, asyncio.Lock] = defaultdict(asyncio.Lock)

    async def is_connected(self, npub: str) -> bool:
        """True when this npub has a holder at the peer. The npub proof may still be pending."""
        return Tokens.from_stored(await self._load(npub)) is not None

    async def _keep(self, npub: str, tokens: Tokens) -> Tokens:
        if not await self._store(npub, tokens.stored()):
            raise self.peer.error(f"Your {self.peer.name} connection could not be saved. Try again shortly.")
        return tokens

    async def _tokens(self, npub: str, *, renew: bool = False) -> Tokens:
        async with self._locks[npub]:
            tokens = Tokens.from_stored(await self._load(npub))
            if tokens is None:
                raise self.peer.not_connected(self.peer.connect_first)
            if not renew and tokens.expires_at > time.time() + _EARLY_SECONDS:
                return tokens
            async with httpx.AsyncClient(timeout=_TIMEOUT) as http:
                try:
                    fresh = await _token(self.peer, http, tokens.client_id, {
                        "grant_type": "refresh_token", "refresh_token": tokens.refresh_token,
                    })
                except httpx.HTTPError:
                    raise self.peer.error(self.peer.unreachable) from None
            return await self._keep(npub, fresh)

    async def _new_holder(self, npub: str) -> Tokens:
        async with httpx.AsyncClient(timeout=_TIMEOUT) as http:
            try:
                tokens = await _connect_holder(self.peer, http)
            except httpx.HTTPError:
                raise self.peer.error(self.peer.unreachable) from None
        return await self._keep(npub, tokens)

    async def connect(self, npub: str) -> dict[str, Any]:
        async with self._locks[npub]:
            if Tokens.from_stored(await self._load(npub)) is None:
                await self._new_holder(npub)
        ask = {"patron_npub": npub, "reason": self.peer.reason}
        try:
            answer = await post_tool(self.peer, (await self._tokens(npub)).access_token, "request_npub_proof", ask)
        except self.peer.not_connected:
            async with self._locks[npub]:
                tokens = await self._new_holder(npub)
            answer = await post_tool(self.peer, tokens.access_token, "request_npub_proof", ask)
        if not answer.get("nonce"):
            raise self.peer.error(str(answer.get("error") or answer.get("message") or f"{self.peer.name} sent no message."))
        relay = str(answer.get("rendezvous_relay") or "")
        relays = [str(item) for item in answer.get("relays") or [] if item]
        if relay and relay not in relays:
            relays.insert(0, relay)
        return {"phrase": answer["nonce"], "relay": relay, "relays": relays}

    async def is_proven(self, npub: str) -> bool:
        """True only when this holder currently holds a valid npub proof."""
        if not await self.is_connected(npub):
            return False
        try:
            answer = await post_tool(self.peer, (await self._tokens(npub)).access_token, "check_proof_status", {
                "patron_npub": npub,
            })
        except self.peer.error:
            return False
        return str(answer.get("status") or "") == "valid"

    async def finish_connect(self, npub: str, phrase: str) -> None:
        answer = await post_tool(self.peer, (await self._tokens(npub)).access_token, "receive_npub_proof", {
            "patron_npub": npub, "nonce": phrase,
        })
        if answer.get("success") is not True:
            raise self.peer.error(finish_reason(answer), code=str(answer.get("error_code") or self.peer.error.default_code))
        if not await self.is_proven(npub):
            raise self.peer.error(PROOF_MISSING, code="homedata_connect")

    async def call(self, npub: str, tool: str, args: dict[str, Any] | None = None) -> dict[str, Any]:
        """A metered call the peer bills to npub, through that npub's holder."""
        merged = {"npub": npub, **(args or {})}
        try:
            answer = await post_tool(self.peer, (await self._tokens(npub)).access_token, tool, merged)
        except self.peer.not_connected:
            answer = await post_tool(self.peer, (await self._tokens(npub, renew=True)).access_token, tool, merged)
        if answer.get("error_code") == "proof_required":
            raise self.peer.not_connected(self.peer.connect_first)
        if answer.get("success") is False:
            code = str(answer.get("error_code") or f"{self.peer.prefix}refused")
            raise self.peer.error(str(answer.get("error") or f"{self.peer.name} refused that request."), code=code)
        return answer

    async def free(self, tool: str, args: dict[str, Any] | None = None) -> dict[str, Any]:
        """A free tool, called with no identity. Nothing is billed."""
        return await post_tool(self.peer, "", tool, dict(args or {}))
