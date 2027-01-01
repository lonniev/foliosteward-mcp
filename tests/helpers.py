"""Signed Nostr events for decision and snapshot tests."""

from __future__ import annotations

import json
import time
from typing import Any

from pynostr.event import Event
from pynostr.key import PrivateKey


def sign_event(key: PrivateKey, content: str, *, kind: int = 1) -> dict[str, Any]:
    event = Event(content=content, kind=kind, pubkey=key.public_key.hex(), created_at=int(time.time()))
    event.sign(key.hex())
    return event.to_dict()


def signed_decision_answer(key: PrivateKey, decision: dict[str, Any], choice: str, note: str = "", **changes: Any) -> dict[str, Any]:
    """What the web app signs when the decider answers in the page."""
    content = {"request_id": decision["id"], "question": decision["question"], "choice": choice, "note": note, **changes}
    return sign_event(key, json.dumps(content), kind=24244)


def signed_decision_reply(key: PrivateKey, request_id: str, choice: str, note: str = "") -> dict[str, Any]:
    payload = {"kind": "approval", "request_id": request_id, "choice": choice, "note": note}
    event = sign_event(key, json.dumps(payload))
    return {
        "payload": payload,
        "signer_npub": key.public_key.bech32(),
        "event": event,
        "event_id": event["id"],
    }
