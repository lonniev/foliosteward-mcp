"""Vendor payment receipts recorded on the folio.

FolioSteward stores the receipt. The CPA decides tax treatment.
A TaskBooth ``taskbooth_task_receipts`` row is accepted as a receipt:
``kind`` (deposit|milestone|award), ``sats``, ``payment_hash``, ``paid_at``,
``payer``, ``payee``, ``refs``, and ``cover_page_ip_option``. ``source`` and
``note`` are FolioSteward fields. ``cover_page_ip_option`` is ignored.
"""

from __future__ import annotations

import json
import re
from datetime import UTC, datetime
from typing import Any

from foliosteward_mcp.errors import FolioError, NotFound
from foliosteward_mcp.refs import parse_ref, stamp
from foliosteward_mcp.store import FolioStore, new_id
from foliosteward_mcp.validate import MAX_PAGE, clip, require_id

RECEIPT_KINDS = ("deposit", "milestone", "award")
PAYMENT_HASH = re.compile(r"^[A-Fa-f0-9]{16,128}$")


def _as_mapping(raw: Any) -> dict[str, Any]:
    if isinstance(raw, str):
        try:
            raw = json.loads(raw)
        except json.JSONDecodeError as exc:
            raise FolioError("receipt must be a JSON object") from exc
    if not isinstance(raw, dict):
        raise FolioError("receipt must be an object")
    return raw


def _sats(value: Any) -> int:
    if isinstance(value, bool) or value in (None, ""):
        raise FolioError("sats must be a positive integer")
    try:
        sats = int(value)
    except (TypeError, ValueError) as exc:
        raise FolioError("sats must be a positive integer") from exc
    if sats < 1:
        raise FolioError("sats must be a positive integer")
    return sats


def _paid_at(value: Any) -> str:
    if isinstance(value, bool) or value in (None, ""):
        raise FolioError("paid_at is required")
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        stamp = datetime.fromtimestamp(int(value), UTC).replace(microsecond=0)
        return stamp.isoformat().replace("+00:00", "Z")
    text = clip(str(value), field="paid_at", required=True, limit=40)
    try:
        datetime.fromisoformat(text)
    except ValueError as exc:
        raise FolioError("paid_at must be an ISO-8601 timestamp or Unix seconds") from exc
    return text


def _refs(raw: Any) -> list[str]:
    if raw in (None, ""):
        return []
    if isinstance(raw, str):
        try:
            parsed = json.loads(raw)
        except json.JSONDecodeError:
            parsed = [raw]
        raw = parsed
    if not isinstance(raw, list):
        raise FolioError("refs must be a list of folio URIs")
    out: list[str] = []
    for item in raw:
        parsed = parse_ref(str(item))
        if parsed["ref"] not in out:
            out.append(parsed["ref"])
    if len(out) > 40:
        raise FolioError("refs may hold at most 40 URIs")
    return out


def parse_receipt(raw: Any, *, default_source: str = "") -> dict[str, Any]:
    """Validate one receipt, including a TaskBooth task-receipt row."""
    data = _as_mapping(raw)
    payment_hash = clip(str(data.get("payment_hash") or ""), field="payment_hash", required=True, limit=128)
    if not PAYMENT_HASH.match(payment_hash):
        raise FolioError("payment_hash must be a hex payment hash")
    kind = clip(str(data.get("kind") or ""), field="kind", limit=20).lower()
    if kind and kind not in RECEIPT_KINDS:
        raise FolioError("kind must be deposit, milestone, or award")
    source = clip(str(data.get("source") or default_source or ""), field="source", required=True, limit=200)
    return {
        "kind": kind,
        "sats": _sats(data.get("sats")),
        "payment_hash": payment_hash.lower(),
        "paid_at": _paid_at(data.get("paid_at")),
        "payer": clip(str(data.get("payer") or ""), field="payer", required=True, limit=120),
        "payee": clip(str(data.get("payee") or ""), field="payee", required=True, limit=120),
        "refs": _refs(data.get("refs")),
        "source": source,
        "note": clip(str(data.get("note") or ""), field="note", limit=2000),
    }


async def all_payments(store: FolioStore, steward: str, office_id: str) -> list[dict[str, Any]]:
    found: list[dict[str, Any]] = []
    offset = 0
    while True:
        page = await store.list_rows(
            "vendor_payments", steward, office_id=office_id, limit=MAX_PAGE, offset=offset,
        )
        found.extend(page["rows"])
        offset += len(page["rows"])
        if offset >= int(page["total"]) or not page["rows"]:
            return found


async def find_by_hash(store: FolioStore, steward: str, office_id: str, payment_hash: str) -> dict[str, Any] | None:
    wanted = payment_hash.lower()
    for row in await all_payments(store, steward, office_id):
        if str(row.get("payment_hash") or "").lower() == wanted:
            return row
    return None


def payments_for_vendor(rows: list[dict[str, Any]], vendor_id: str) -> list[dict[str, Any]]:
    return [row for row in rows if row.get("vendor_id") == vendor_id]


def payments_for_asset(rows: list[dict[str, Any]], asset_ref: str) -> list[dict[str, Any]]:
    found = []
    for row in rows:
        refs = row.get("refs") or []
        if isinstance(refs, str):
            try:
                refs = json.loads(refs)
            except json.JSONDecodeError:
                refs = []
        if asset_ref in refs:
            found.append(row)
    return found


def public_payment(row: dict[str, Any]) -> dict[str, Any]:
    refs = row.get("refs") or []
    if isinstance(refs, str):
        try:
            refs = json.loads(refs)
        except json.JSONDecodeError:
            refs = []
    return {
        "id": row.get("id"),
        "office_id": row.get("office_id"),
        "vendor_id": row.get("vendor_id"),
        "kind": row.get("kind") or "",
        "sats": int(row.get("sats") or 0),
        "payment_hash": row.get("payment_hash") or "",
        "paid_at": row.get("paid_at") or "",
        "payer": row.get("payer") or "",
        "payee": row.get("payee") or "",
        "refs": list(refs),
        "source": row.get("source") or "",
        "note": row.get("note") or "",
    }


async def attach_history(
    store: FolioStore, steward: str, kind: str, row: dict[str, Any],
) -> dict[str, Any]:
    """Attach payment_history to a vendor or asset record."""
    out = dict(row)
    office_id = str(out.get("office_id") or "")
    if not office_id or kind not in {"vendors", "assets"}:
        return out
    recorded = await all_payments(store, steward, office_id)
    if kind == "vendors":
        history = payments_for_vendor(recorded, str(out.get("id") or ""))
    else:
        asset_ref = str(out.get("ref") or "")
        history = payments_for_asset(recorded, asset_ref) if asset_ref else []
    out["payment_history"] = [public_payment(item) for item in history]
    return out


async def record_vendor_payment(
    store: FolioStore,
    steward: str,
    *,
    office_id: str,
    vendor_id: str,
    receipt: Any,
) -> dict[str, Any]:
    office_id = require_id(office_id, field="office_id")
    vendor_id = require_id(vendor_id, field="vendor_id")
    vendor = await store.get_row("vendors", steward, vendor_id)
    if vendor.get("office_id") != office_id:
        raise NotFound("That vendor is not in this family office.")
    parsed = parse_receipt(receipt)
    for ref in parsed["refs"]:
        target = parse_ref(ref)
        if target["office_id"] != office_id:
            raise FolioError("every receipt ref must name a record in this family office")
        if target["kind"] != "office":
            found = await store.get_row(target["table"], steward, target["id"])
            if found.get("office_id") != office_id:
                raise FolioError("every receipt ref must name a record in this family office")
        else:
            await store.get_row("offices", steward, office_id)
    existing = await find_by_hash(store, steward, office_id, parsed["payment_hash"])
    if existing is not None:
        if existing.get("vendor_id") != vendor_id:
            raise FolioError("that payment_hash is already recorded for another vendor")
        payment = public_payment(existing)
        vendor = await attach_history(store, steward, "vendors", vendor)
        return {
            "success": True,
            "idempotent": True,
            "payment": payment,
            "vendor": vendor,
        }
    row = {
        "id": new_id("pay"),
        "office_id": office_id,
        "vendor_id": vendor_id,
        **parsed,
    }
    saved = await store.upsert("vendor_payments", steward, row)
    vendor = await attach_history(store, steward, "vendors", vendor)
    assets = []
    for ref in parsed["refs"]:
        target = parse_ref(ref)
        if target["kind"] != "asset":
            continue
        asset = await store.get_row("assets", steward, target["id"])
        asset = stamp("assets", asset)
        assets.append(await attach_history(store, steward, "assets", asset))
    return {
        "success": True,
        "idempotent": False,
        "payment": public_payment(saved),
        "vendor": vendor,
        "assets": assets,
    }
