"""Folio refs round-trip, get_by_ref permissions, and vendor payment receipts."""

from __future__ import annotations

import os

import pytest
from pynostr.key import PrivateKey

os.environ.setdefault("TOLLBOOTH_NOSTR_OPERATOR_NSEC", PrivateKey().nsec)

from foliosteward_mcp import access, domain, payments, reporting, server
from foliosteward_mcp.errors import FolioError
from foliosteward_mcp.refs import format_ref, parse_ref
from tests.memory_groups import MemoryGroupStore
from tests.test_office_roles import _join, _npub


@pytest.fixture
def groups(monkeypatch):
    from types import SimpleNamespace
    from unittest.mock import AsyncMock

    from tollbooth.tools.proof import ApprovalReply

    memory = MemoryGroupStore()

    async def _group_store():
        return memory

    async def _proven(_npub: str):
        return None

    monkeypatch.setattr(server.runtime, "group_store", _group_store)
    monkeypatch.setattr(server.runtime, "require_caller_proof", _proven)

    class _Revocations:
        async def is_revoked(self, *_args, **_kwargs):
            return False

    async def _revocations():
        return _Revocations()

    monkeypatch.setattr(server.runtime, "proof_grant_revocations", _revocations)
    monkeypatch.setattr(server.runtime, "courier", AsyncMock(return_value=SimpleNamespace(_exchange=object())))

    async def _sent(*_args, **_kwargs):
        return {"success": True, "nonce": "quiet-fern-22"}

    async def _collected(*_args, **_kwargs):
        return ApprovalReply(payload={"confirm": "ok"}, patron_sig="ab" * 64, patron_event_id="seal-1", popped=1)

    monkeypatch.setattr("tollbooth.tools.teams.send_approval_request", _sent)
    monkeypatch.setattr("tollbooth.tools.teams.collect_signed_approval", _collected)
    yield memory


def test_ref_grammar_round_trips():
    office = format_ref("office", "off-abc123")
    assert office == "folio://office/off-abc123"
    parsed = parse_ref(office)
    assert parsed["kind"] == "office"
    assert parsed["id"] == "off-abc123"
    asset = format_ref("asset", "off-abc123", "ast-99")
    assert asset == "folio://office/off-abc123/asset/ast-99"
    again = parse_ref(asset)
    assert again["table"] == "assets"
    assert again["office_id"] == "off-abc123"
    assert again["id"] == "ast-99"
    with pytest.raises(FolioError, match="folio://office"):
        parse_ref("https://example.com/asset/1")


async def _folio(store, owner: str) -> dict[str, str]:
    office = await access.save_office(server.runtime, store, owner, name="Hill House", short="Hill")
    office_id = office["office"]["id"]
    estate = await domain.save_estate(store, owner, office_id=office_id, name="Home estate")
    prop = await domain.save_property(store, owner, office_id=office_id, name="Manor", estate_id=estate["estate"]["id"])
    zone = await domain.save_zone(store, owner, office_id=office_id, property_id=prop["property"]["id"], name="North lawn")
    asset = await domain.save_asset(
        store, owner, office_id=office_id, category="house", name="Manor house",
        property_id=prop["property"]["id"],
    )
    staff = await domain.save_staff(store, owner, office_id=office_id, name="Lee", staff_npub=owner)
    vendor = await domain.save_vendor(
        store, owner, office_id=office_id, name="Oak Arbor", craft="grounds",
        w9_status="on_file", entity_type="llc",
    )
    task = await domain.save_task(
        store, owner, office_id=office_id, title="Hedge", assignee_ref=format_ref("vendor", office_id, vendor["vendor"]["id"]),
    )
    return {
        "office_id": office_id,
        "estate_id": estate["estate"]["id"],
        "property_id": prop["property"]["id"],
        "zone_id": zone["zone"]["id"],
        "asset_id": asset["asset"]["id"],
        "staff_id": staff["staff"]["id"],
        "vendor_id": vendor["vendor"]["id"],
        "task_id": task["task"]["id"],
    }


async def test_list_and_get_stamp_refs_and_get_by_ref_round_trips(store, groups):
    owner = _npub()
    ids = await _folio(store, owner)
    listed = await access.list_collection(server.runtime, store, "assets", owner, office_id=ids["office_id"])
    asset_ref = format_ref("asset", ids["office_id"], ids["asset_id"])
    assert listed["rows"][0]["ref"] == asset_ref
    got = await access.get_record(server.runtime, store, "assets", owner, ids["asset_id"])
    assert got["row"]["ref"] == asset_ref
    resolved = await access.get_by_ref(server.runtime, store, owner, asset_ref)
    assert resolved["row"]["id"] == ids["asset_id"]
    assert resolved["kind"] == "asset"
    office = await access.get_by_ref(server.runtime, store, owner, format_ref("office", ids["office_id"]))
    assert office["row"]["id"] == ids["office_id"]
    for kind, key, table in (
        ("estate", "estate_id", "estates"),
        ("property", "property_id", "properties"),
        ("zone", "zone_id", "zones"),
        ("staff", "staff_id", "staff"),
        ("vendor", "vendor_id", "vendors"),
        ("task", "task_id", "tasks"),
    ):
        ref = format_ref(kind, ids["office_id"], ids[key])
        found = await access.get_by_ref(server.runtime, store, owner, ref)
        assert found["row"]["id"] == ids[key]
        assert found["row"]["ref"] == ref
        listed_kind = await access.list_collection(server.runtime, store, table, owner, office_id=ids["office_id"])
        assert listed_kind["rows"][0]["ref"] == ref
    # A ref handed out while a Task was a work order or a dispatch still opens it.
    for old in ("work_order", "dispatch"):
        found = await access.get_by_ref(server.runtime, store, owner, f"folio://office/{ids['office_id']}/{old}/{ids['task_id']}")
        assert (found["kind"], found["ref"]) == ("task", format_ref("task", ids["office_id"], ids["task_id"]))


async def test_get_by_ref_honors_the_same_read_roles_as_get(store, groups):
    owner = _npub()
    staff = _npub()
    advisor = _npub()
    outsider = _npub()
    ids = await _folio(store, owner)
    await _join(owner, staff, ids["office_id"], "staff")
    await _join(owner, advisor, ids["office_id"], "advisor")
    asset_ref = format_ref("asset", ids["office_id"], ids["asset_id"])
    staff_got = await access.get_by_ref(server.runtime, store, staff, asset_ref)
    assert staff_got["row"]["id"] == ids["asset_id"]
    with pytest.raises(FolioError, match="principal, steward, staff"):
        await access.get_by_ref(server.runtime, store, advisor, asset_ref)
    with pytest.raises(FolioError):
        await access.get_by_ref(server.runtime, store, outsider, asset_ref)
    vendor_ref = format_ref("vendor", ids["office_id"], ids["vendor_id"])
    assert (await access.get_by_ref(server.runtime, store, staff, vendor_ref))["row"]["id"] == ids["vendor_id"]
    with pytest.raises(FolioError, match="principal, steward, staff"):
        await access.get_by_ref(server.runtime, store, advisor, vendor_ref)


async def test_record_vendor_payment_is_idempotent_and_lands_on_the_asset(store, groups):
    owner = _npub()
    ids = await _folio(store, owner)
    asset_ref = format_ref("asset", ids["office_id"], ids["asset_id"])
    receipt = {
        "kind": "award",
        "sats": 15000,
        "payment_hash": "bb" * 16,
        "paid_at": "2026-07-04T15:00:00Z",
        "payer": owner,
        "payee": owner,
        "refs": [asset_ref],
        "source": "taskbooth:task-1",
        "note": "Hedge award",
    }
    first = await payments.record_vendor_payment(
        store, owner, office_id=ids["office_id"], vendor_id=ids["vendor_id"], receipt=receipt,
    )
    assert first["idempotent"] is False
    assert first["payment"]["sats"] == 15000
    second = await payments.record_vendor_payment(
        store, owner, office_id=ids["office_id"], vendor_id=ids["vendor_id"], receipt=receipt,
    )
    assert second["idempotent"] is True
    assert second["payment"]["id"] == first["payment"]["id"]
    vendor = await access.get_record(server.runtime, store, "vendors", owner, ids["vendor_id"])
    assert len(vendor["row"]["payment_history"]) == 1
    asset = await access.get_record(server.runtime, store, "assets", owner, ids["asset_id"])
    assert asset["row"]["payment_history"][0]["payment_hash"] == "bb" * 16
    roster = await reporting.vendor_roster(store, owner, office_id=ids["office_id"], year=2026)
    assert roster["rows"][0]["payments_sats"] == 15000
    package = await reporting.tax_package(store, owner, office_id=ids["office_id"], year=2026)
    assert package["form_1099_inputs"][0]["payments_sats"] == 15000
    assert package["form_1099_inputs"][0]["entity_type"] == "llc"


async def test_taskbooth_receipt_shape_is_accepted(store, groups):
    owner = _npub()
    ids = await _folio(store, owner)
    receipt = {
        "kind": "deposit",
        "sats": 3000,
        "payment_hash": "cc" * 16,
        "paid_at": 1780000000,
        "payer": owner,
        "payee": owner,
        "refs": [format_ref("asset", ids["office_id"], ids["asset_id"])],
        "source": "taskbooth:task-9",
    }
    saved = await payments.record_vendor_payment(
        store, owner, office_id=ids["office_id"], vendor_id=ids["vendor_id"], receipt=receipt,
    )
    assert saved["payment"]["kind"] == "deposit"
    assert saved["payment"]["paid_at"]


async def test_staff_cannot_record_a_vendor_payment(store, groups):
    owner = _npub()
    staff = _npub()
    ids = await _folio(store, owner)
    await _join(owner, staff, ids["office_id"], "staff")
    with pytest.raises(FolioError, match="principal, steward"):
        await access.owner_for_office_write(server.runtime, store, staff, ids["office_id"])
