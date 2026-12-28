"""Family-office scoping, pagination, rolodex, decisions, staff, and guardrails."""

from __future__ import annotations

import pytest

from foliosteward_mcp import domain
from foliosteward_mcp.errors import FolioError, GuardrailError
from foliosteward_mcp.store import MemoryStore
from tests.helpers import signed_decision_reply


async def _office(store: MemoryStore, npub: str, name: str = "Ashcombe") -> str:
    saved = await domain.save_office(store, npub, name=name, short=name, principal="Principal", place="Cotswolds")
    return saved["office"]["id"]


async def test_offices_are_scoped_to_the_steward_and_paginated(store, steward):
    _, npub = steward
    first = await _office(store, npub, "Ashcombe")
    await _office(store, npub, "San Mateo")
    page = await domain.list_collection(store, "offices", npub, office_id="all", limit=1, offset=0)
    assert page["total"] == 2
    assert len(page["rows"]) == 1
    scoped = await domain.list_collection(store, "offices", npub, office_id=first, limit=20, offset=0)
    assert scoped["total"] == 1
    assert scoped["rows"][0]["id"] == first


async def test_cross_office_assets_and_single_office_filter(store, steward):
    _, npub = steward
    ash = await _office(store, npub, "Ashcombe")
    san = await _office(store, npub, "San Mateo")
    await domain.save_asset(store, npub, office_id=ash, category="house", name="Bibury Stone Manor", image_ref="/images/houses.jpg")
    await domain.save_asset(store, npub, office_id=san, category="house", name="Rancho San Mateo", image_ref="/images/houses.jpg")
    all_rows = await domain.list_collection(store, "assets", npub, office_id="all", limit=20, offset=0)
    one = await domain.list_collection(store, "assets", npub, office_id=ash, limit=20, offset=0)
    assert all_rows["total"] == 2
    assert one["total"] == 1
    assert one["rows"][0]["image_ref"] == "/images/houses.jpg"


async def test_rolodex_is_nostr_native_and_rejects_secret_fields(store, steward):
    _, npub = steward
    office = await _office(store, npub)
    saved = await domain.save_rolodex(
        store, npub, office_id=office, category="clergy", name="Fr. Hale",
        contact_npub=npub, nip05="chaplain@bibury.example", notes="Chapel offices",
        custom_fields=[{"key": "Chapel", "value": "Bibury"}],
    )
    assert saved["entry"]["npub"] == npub
    assert "email" not in saved["entry"]
    with pytest.raises(GuardrailError):
        await domain.save_rolodex(
            store, npub, office_id=office, category="vendor", name="Gate Co",
            contact_npub=npub, custom_fields=[{"key": "gate PIN", "value": "1234"}],
        )


async def test_decision_round_trip_records_signed_event(store, courier, steward):
    key, npub = steward
    office = await _office(store, npub)
    saved = await domain.save_decision(
        store, npub, office_id=office, title="Roof escrow", question="Authorise the roof?",
        decider_npub=npub, options=["Approve", "Decline", "Defer"],
    )
    decision_id = saved["decision"]["id"]
    sent = await domain.request_decision(store, courier, npub, decision_id)
    assert sent["delivered"] is True
    pending = await domain.collect_decision(store, courier, npub, decision_id)
    assert pending["status"] == "pending"
    courier.put_reply(npub, decision_id, signed_decision_reply(key, decision_id, "Approve", "Proceed."))
    collected = await domain.collect_decision(store, courier, npub, decision_id)
    assert collected["status"] == "approved"
    assert collected["decision"]["signed_event_id"]
    assert collected["decision"]["response_note"] == "Proceed."


async def test_staff_dispatch_and_work_orders(store, steward):
    _, npub = steward
    office = await _office(store, npub)
    staff = await domain.save_staff(store, npub, office_id=office, name="Carlo", staff_npub=npub, role="Pilot")
    dispatch = await domain.save_dispatch(
        store, npub, office_id=office, title="Return the cattle", staff_id=staff["staff"]["id"], estate="Rancho",
    )
    assert dispatch["dispatch"]["status"] == "queued"
    moved = await domain.set_dispatch_status(store, npub, dispatch["dispatch"]["id"], "in_progress")
    assert moved["dispatch"]["status"] == "in_progress"
    work = await domain.save_work_order(store, npub, office_id=office, task="Slate ridge inspection", asset="Manor")
    listed = await domain.list_collection(store, "work_orders", npub, office_id=office, limit=20, offset=0)
    assert listed["total"] == 1
    assert work["work_order"]["status"] == "open"


async def test_pagination_rejects_unbounded_pages(store, steward):
    _, npub = steward
    with pytest.raises(FolioError):
        await domain.list_collection(store, "offices", npub, limit=0, offset=0)
    with pytest.raises(FolioError):
        await domain.list_collection(store, "offices", npub, limit=500, offset=0)


async def test_call_log_records_the_calling_npub(store, steward):
    _, npub = steward
    await store.log_call(npub, "list_assets", "all")
    logged = await store.list_rows("call_log", npub, limit=20, offset=0)
    assert logged["total"] == 1
    assert logged["rows"][0]["tool"] == "list_assets"
