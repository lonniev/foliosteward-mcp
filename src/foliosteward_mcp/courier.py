"""Deliver decision requests and collect signed replies over Secure Courier.

Gift-wrap construction, encryption, and seal verification stay in tollbooth-dpyc.
This module chooses the payload and the SDK approval gift-wrap tag that the
Pricing Studio Watch app already understands.
"""

from __future__ import annotations

import asyncio
import json
import logging
from typing import Any, Protocol

from tollbooth.tools.proof import APPROVAL_GIFT_WRAP_TAG

from foliosteward_mcp.errors import FolioError

logger = logging.getLogger(__name__)

REQUEST_KIND = "approval"
RESPONSE_KIND = "approval"
GIFT_WRAP_OUTER_TAGS = [["t", APPROVAL_GIFT_WRAP_TAG]]
_EXPIRES_IN = 86400


class CourierTransport(Protocol):
    async def dispatch(self, decider_npub: str, payload: dict[str, Any]) -> dict[str, Any]: ...
    async def collect(self, decider_npub: str, request_id: str) -> dict[str, Any] | None: ...


class SdkCourierTransport:
    """Live transport: SDK gift wrap out, SDK unwrap and seal check in."""

    def __init__(self, runtime: Any) -> None:
        self._runtime = runtime

    async def dispatch(self, decider_npub: str, payload: dict[str, Any]) -> dict[str, Any]:
        exchange = await self._exchange()
        body = json.dumps(payload, separators=(",", ":"), sort_keys=True)
        greeting = (
            f"FolioSteward asks you to decide: {payload.get('title')}. "
            f"Reply with one of: {', '.join(payload.get('options') or [])}."
        )
        try:
            landed = await asyncio.to_thread(
                exchange.send_dm,
                decider_npub,
                f"{greeting}\n\n{body}",
                rumor_tags=[["kind", REQUEST_KIND], ["request_id", payload["request_id"]]],
                expires_in=_EXPIRES_IN,
                outer_tags=GIFT_WRAP_OUTER_TAGS,
            )
        except Exception as exc:
            raise FolioError(f"Secure Courier could not deliver the decision request: {exc}") from exc
        if not landed:
            raise FolioError("Secure Courier gift wrap was refused by the relays")
        return {"delivered": True, "request_id": payload["request_id"]}

    async def collect(self, decider_npub: str, request_id: str) -> dict[str, Any] | None:
        from tollbooth.npub import npub_to_hex

        exchange = await self._exchange()
        patron_hex = npub_to_hex(decider_npub)
        await asyncio.to_thread(exchange._fetch_dms_from_relays)
        for candidate in exchange._find_dm_candidates(patron_hex):
            try:
                plaintext = exchange._decrypt_dm(candidate, patron_hex)
            except Exception:
                logger.debug("skipping undecryptable courier DM", exc_info=True)
                continue
            payload = _extract_json(plaintext) or _plain_choice(plaintext)
            if payload is None:
                continue
            if payload.get("request_id") not in (None, "", request_id) and payload.get("request_id") != request_id:
                continue
            if payload.get("request_id") in (None, "") and payload.get("choice") and request_id not in (plaintext or ""):
                continue
            signer_event = candidate.get("_sender_event") or {}
            signer_hex = signer_event.get("pubkey") or candidate.get("pubkey") or ""
            signer_npub = _hex_to_npub(signer_hex) if signer_hex else ""
            return {
                "payload": payload,
                "signer_npub": signer_npub,
                "event": signer_event,
                "event_id": signer_event.get("id") or candidate.get("id") or "",
            }
        return None

    async def _exchange(self) -> Any:
        courier = await self._runtime.courier()
        exchange = getattr(courier, "_exchange", None)
        if exchange is None:
            raise FolioError("Secure Courier is not ready")
        return exchange


class MemoryCourier:
    """In-process Courier stand-in. Verification still runs on collect."""

    def __init__(self) -> None:
        self.sent: list[tuple[str, dict[str, Any]]] = []
        self.replies: dict[tuple[str, str], dict[str, Any]] = {}
        self.fail_dispatch = False

    async def dispatch(self, decider_npub: str, payload: dict[str, Any]) -> dict[str, Any]:
        if self.fail_dispatch:
            raise FolioError("Secure Courier could not deliver the decision request")
        self.sent.append((decider_npub, payload))
        return {"delivered": True, "request_id": payload["request_id"]}

    async def collect(self, decider_npub: str, request_id: str) -> dict[str, Any] | None:
        return self.replies.get((decider_npub, request_id))

    def put_reply(self, decider_npub: str, request_id: str, reply: dict[str, Any]) -> None:
        self.replies[(decider_npub, request_id)] = reply


_transport: CourierTransport | None = None


def configure_courier(transport: CourierTransport) -> None:
    global _transport
    _transport = transport


def reset_courier() -> None:
    global _transport
    _transport = None


async def get_courier(runtime: Any) -> CourierTransport:
    global _transport
    if _transport is not None:
        return _transport
    _transport = SdkCourierTransport(runtime)
    return _transport


def verify_signed_reply(reply: dict[str, Any], decider_npub: str) -> dict[str, Any]:
    from tollbooth.nostr_credentials import _verify_signed_layer
    from tollbooth.npub import npub_to_hex

    if reply.get("signer_npub") != decider_npub:
        raise FolioError("decision response was not signed by the asked npub")
    event = reply.get("event") or {}
    if not event:
        raise FolioError("decision response is missing its signed event")
    if event.get("pubkey") != npub_to_hex(decider_npub):
        raise FolioError("decision response was not signed by the asked npub")
    try:
        _verify_signed_layer(event, "decision approval")
    except Exception as exc:
        raise FolioError(f"decision response signature does not verify: {exc}") from exc
    payload = reply.get("payload") or {}
    choice = str(payload.get("choice") or payload.get("decision") or "").strip()
    if not choice:
        raise FolioError("decision response is missing a choice")
    return {
        "choice": choice,
        "note": str(payload.get("note") or payload.get("response_note") or "").strip(),
        "event_id": reply.get("event_id") or event.get("id") or "",
    }


def status_for_choice(choice: str) -> str:
    text = choice.strip().lower()
    mapping = {
        "approve": "approved",
        "approved": "approved",
        "decline": "declined",
        "declined": "declined",
        "deny": "declined",
        "denied": "declined",
        "defer": "deferred",
        "deferred": "deferred",
    }
    if text not in mapping:
        raise FolioError("choice must be Approve, Decline, or Defer")
    return mapping[text]


def _extract_json(plaintext: str) -> dict[str, Any] | None:
    text = (plaintext or "").strip()
    start = text.find("{")
    end = text.rfind("}")
    if start < 0 or end <= start:
        return None
    try:
        data = json.loads(text[start : end + 1])
    except json.JSONDecodeError:
        return None
    return data if isinstance(data, dict) else None


def _plain_choice(plaintext: str) -> dict[str, Any] | None:
    text = (plaintext or "").strip()
    if not text:
        return None
    first = text.splitlines()[0].strip()
    try:
        status_for_choice(first)
    except FolioError:
        return None
    return {"choice": first, "note": "\n".join(text.splitlines()[1:]).strip()}


def _hex_to_npub(pubkey_hex: str) -> str:
    from pynostr.key import PublicKey  # type: ignore[import-untyped]

    return PublicKey(bytes.fromhex(pubkey_hex)).bech32()
