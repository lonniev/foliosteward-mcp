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
# The event a decider signs to answer in the web app.
DECISION_ANSWER_KIND = 24244
GIFT_WRAP_OUTER_TAGS = [["t", APPROVAL_GIFT_WRAP_TAG]]
_EXPIRES_IN = 86400


class CourierTransport(Protocol):
    async def dispatch(self, decider_npub: str, payload: dict[str, Any]) -> dict[str, Any]: ...
    async def collect(self, decider_npub: str, request_id: str, options: list[str]) -> dict[str, Any] | None: ...


class SdkCourierTransport:
    """Live transport: SDK gift wrap out, SDK unwrap and seal check in."""

    def __init__(self, runtime: Any) -> None:
        self._runtime = runtime

    async def dispatch(self, decider_npub: str, payload: dict[str, Any]) -> dict[str, Any]:
        exchange = await self._exchange()
        body = json.dumps(payload, separators=(",", ":"), sort_keys=True)
        greeting = (
            f"FolioSteward asks you to decide: {payload.get('title')}. "
            f"{payload.get('question')} "
            f"Reply with one of: {', '.join(payload.get('options') or [])}. "
            f"Include this code in your reply: {payload['request_id']}"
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

    async def collect(self, decider_npub: str, request_id: str, options: list[str]) -> dict[str, Any] | None:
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
            payload = _extract_json(plaintext) or {}
            if not (payload.get("choice") or payload.get("decision")):
                payload = _plain_choice(plaintext, request_id, options) or {}
            if (payload.get("request_id") or "") != request_id and (payload.get("request_id") or request_id not in plaintext):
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

    async def collect(self, decider_npub: str, request_id: str, options: list[str]) -> dict[str, Any] | None:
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


_STATUS_FOR = {
    "approve": "approved",
    "approved": "approved",
    "decline": "declined",
    "declined": "declined",
    "deny": "declined",
    "denied": "declined",
    "defer": "deferred",
    "deferred": "deferred",
}


def settle_choice(choice: str, options: list[str]) -> tuple[str, str]:
    """The option an answer picks, and the status it gives the decision.

    "Approved" picks "Approve". An option of the office's own, such as a bid, gives "answered".
    """
    text = choice.strip().lower()
    status = _STATUS_FOR.get(text, "answered")
    for option in options:
        if option.strip().lower() == text:
            return option, status
    for option in options:
        if status != "answered" and _STATUS_FOR.get(option.strip().lower()) == status:
            return option, status
    raise FolioError(f"the answer must be one of: {', '.join(options)}")


def answer_from_event(signed_event: Any, decision: dict[str, Any]) -> dict[str, Any]:
    """An answer the decider signed in the web app, shaped like a Secure Courier reply.

    The signed text names the decision and repeats its question, so it can answer nothing else.
    """
    event = signed_event
    if isinstance(event, str):
        event = _extract_json(event)
    if not isinstance(event, dict) or event.get("kind") != DECISION_ANSWER_KIND:
        raise FolioError("signed_event is not a signed decision answer")
    payload = _extract_json(str(event.get("content") or "")) or {}
    if payload.get("request_id") != decision["id"] or payload.get("question") != decision["question"]:
        raise FolioError("the signed answer is for another question")
    signer = str(event.get("pubkey") or "")
    try:
        signer_npub = _hex_to_npub(signer)
    except Exception as exc:
        raise FolioError("the signed answer names no signer") from exc
    return {"payload": payload, "signer_npub": signer_npub, "event": event, "event_id": str(event.get("id") or "")}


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


def _plain_choice(plaintext: str, request_id: str, options: list[str]) -> dict[str, Any] | None:
    """A reply typed as words: one option and the decision's code, in any order. Other lines are the note."""
    if request_id not in (plaintext or ""):
        return None
    lines = [line.replace(request_id, "").strip(" \t.,:;()\"'") for line in plaintext.splitlines()]
    for index, line in enumerate(lines):
        try:
            settle_choice(line, options)
        except FolioError:
            continue
        return {"request_id": request_id, "choice": line, "note": "\n".join(lines[:index] + lines[index + 1:]).strip()}
    return None


def _hex_to_npub(pubkey_hex: str) -> str:
    from pynostr.key import PublicKey  # type: ignore[import-untyped]

    return PublicKey(bytes.fromhex(pubkey_hex)).bech32()
