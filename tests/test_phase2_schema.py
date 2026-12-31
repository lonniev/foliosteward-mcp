"""Phase 2 property schema: economics, valuations, stakeholders, and bookings."""

from __future__ import annotations

import pytest

from foliosteward_mcp import access, bookings, domain, reporting, server
from foliosteward_mcp.errors import FolioError
from foliosteward_mcp.refs import format_ref
from foliosteward_mcp.store import MemoryStore
from foliosteward_mcp.validate import ASSET_CATEGORIES
from tests.memory_groups import MemoryGroupStore

NEW_TOOLS = {
    "foliosteward_list_valuations": "1b3270b0-6b5d-5990-8237-da91ce62e5f9",
    "foliosteward_record_valuation": "1c0cbf66-60fe-5a08-af3f-b725f7b7ac1d",
    "foliosteward_list_stakeholders": "ea52dba4-11dd-5a4b-b151-af49ffff0f6a",
    "foliosteward_save_stakeholder": "7e6aede0-bb12-531c-a71e-05adb8572276",
    "foliosteward_list_bookings": "ccbad465-67d5-536d-bc4a-43e3efa5c0f1",
}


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


async def _office(store: MemoryStore, npub: str) -> str:
    saved = await domain.save_office(
        store, npub, name="Ashcombe", short="Ash", principal="Principal", place="Cotswolds"
    )
    return saved["office"]["id"]


async def _property(store: MemoryStore, npub: str, office: str, **fields):
    saved = await domain.save_property(store, npub, office_id=office, name="Manor", **fields)
    return saved["property"]


def test_asset_categories_include_the_phase_two_kinds():
    for category in ("fine_art", "boat", "real_estate", "house", "yacht", "plane", "auto", "golf", "falconry"):
        assert category in ASSET_CATEGORIES


async def test_inline_economics_round_trip_and_survive_an_update_that_omits_them(store, steward):
    _, npub = steward
    office = await _office(store, npub)
    saved = await _property(
        store,
        npub,
        office,
        estimated_value_usd=1_250_000,
        valuation_source="appraisal",
        valuation_as_of="2026-11-01",
        monthly_income_usd=4200,
        monthly_carrying_cost_usd=1800,
    )
    assert saved["estimated_value_usd"] == 1_250_000
    assert saved["valuation_source"] == "appraisal"
    again = await domain.save_property(store, npub, office_id=office, name="Manor", property_id=saved["id"])
    assert again["property"]["estimated_value_usd"] == 1_250_000
    assert again["property"]["monthly_income_usd"] == 4200
    asset = (
        await domain.save_asset(
            store,
            npub,
            office_id=office,
            category="fine_art",
            name="Landscape",
            estimated_value_usd=80_000,
            monthly_carrying_cost_usd=120,
        )
    )["asset"]
    kept = await domain.save_asset(
        store, npub, office_id=office, category="fine_art", name="Landscape", asset_id=asset["id"]
    )
    assert kept["asset"]["estimated_value_usd"] == 80_000
    boat = (await domain.save_asset(store, npub, office_id=office, category="boat", name="Launch"))["asset"]
    land = (await domain.save_asset(store, npub, office_id=office, category="real_estate", name="Pasture"))["asset"]
    assert boat["category"] == "boat"
    assert land["category"] == "real_estate"


async def test_valuation_history_and_subject_picture(store, steward):
    _, npub = steward
    office = await _office(store, npub)
    prop = await _property(
        store, npub, office, estimated_value_usd=900_000, monthly_income_usd=3000, monthly_carrying_cost_usd=1100
    )
    ref = format_ref("property", office, prop["id"])
    first = await domain.record_valuation(
        store,
        npub,
        office_id=office,
        subject_ref=ref,
        value_usd=880_000,
        kind="appraisal",
        source="local",
        as_of="2026-06-01",
    )
    await domain.record_valuation(
        store,
        npub,
        office_id=office,
        subject_ref=ref,
        value_usd=910_000,
        kind="retail_comp",
        source="broker_comp",
        as_of="2026-12-01",
    )
    page = await domain.list_valuations(store, npub, office_id=office, subject_ref=ref, limit=1, offset=0)
    assert page["total"] == 2
    assert len(page["rows"]) == 1
    picture = await domain.attach_subject_picture(store, npub, "properties", prop)
    assert picture["economics"]["estimated_value_usd"] == 900_000
    assert picture["economics"]["net_monthly_cash_flow_usd"] == 1900
    assert picture["economics"]["valuations_count"] == 2
    assert first["valuation"]["kind"] == "appraisal"


async def test_stakeholders_enforce_ownership_pct_bounds(store, steward):
    _, npub = steward
    office = await _office(store, npub)
    prop = await _property(store, npub, office)
    ref = format_ref("property", office, prop["id"])
    saved = await domain.save_stakeholder(
        store,
        npub,
        office_id=office,
        subject_ref=ref,
        name="Ada Owner",
        role="owner",
        ownership_pct=60,
    )
    assert saved["stakeholder"]["ownership_pct"] == 60
    await domain.save_stakeholder(
        store,
        npub,
        office_id=office,
        subject_ref=ref,
        name="Bea Partner",
        role="co_owner",
        ownership_pct=0,
    )
    await domain.save_stakeholder(
        store,
        npub,
        office_id=office,
        subject_ref=ref,
        name="Cam Buyer",
        role="prospective_buyer",
        ownership_pct=100,
        status="in_talks",
    )
    with pytest.raises(FolioError, match="ownership_pct"):
        await domain.save_stakeholder(
            store,
            npub,
            office_id=office,
            subject_ref=ref,
            name="Too much",
            role="investor",
            ownership_pct=100.1,
        )
    with pytest.raises(FolioError, match="ownership_pct"):
        await domain.save_stakeholder(
            store,
            npub,
            office_id=office,
            subject_ref=ref,
            name="Negative",
            role="investor",
            ownership_pct=-1,
        )
    picture = await domain.attach_subject_picture(store, npub, "properties", prop)
    assert {row["name"] for row in picture["stakeholders"]} == {"Ada Owner", "Bea Partner", "Cam Buyer"}


async def test_booking_overlap_self_update_and_canceled_does_not_block(store, steward):
    _, npub = steward
    office = await _office(store, npub)
    prop = await _property(store, npub, office)
    ref = format_ref("property", office, prop["id"])
    first = await bookings.request_booking(
        store,
        npub,
        office_id=office,
        created_by=npub,
        subject_ref=ref,
        starts_on="2027-06-01",
        ends_on="2027-06-10",
        holder_name="Family",
        kind="family_stay",
        confirm=True,
        can_confirm=True,
    )
    with pytest.raises(FolioError, match="Family") as conflict:
        await bookings.request_booking(
            store,
            npub,
            office_id=office,
            created_by=npub,
            subject_ref=ref,
            starts_on="2027-06-08",
            ends_on="2027-06-12",
            holder_name="Guest",
            kind="guest",
        )
    assert "2027-06-01" in str(conflict.value)
    assert "2027-06-10" in str(conflict.value)
    updated = await bookings.update_booking(
        store,
        npub,
        booking_id=first["booking"]["id"],
        caller=npub,
        can_manage=True,
        starts_on="2027-06-02",
        ends_on="2027-06-09",
        holder_name="Family",
        kind="family_stay",
    )
    assert updated["booking"]["starts_on"] == "2027-06-02"
    await bookings.cancel_booking(
        store,
        npub,
        booking_id=first["booking"]["id"],
        caller=npub,
        can_manage=True,
    )
    guest = await bookings.request_booking(
        store,
        npub,
        office_id=office,
        created_by=npub,
        subject_ref=ref,
        starts_on="2027-06-03",
        ends_on="2027-06-08",
        holder_name="Guest",
        kind="guest",
        confirm=True,
        can_confirm=True,
    )
    assert guest["booking"]["holder_name"] == "Guest"
    with pytest.raises(FolioError, match="starts_on"):
        await bookings.request_booking(
            store,
            npub,
            office_id=office,
            created_by=npub,
            subject_ref=ref,
            starts_on="2027-07-10",
            ends_on="2027-07-01",
            holder_name="Backwards",
            kind="blackout",
        )


async def test_invalid_subject_ref_is_rejected(store, steward):
    _, npub = steward
    office = await _office(store, npub)
    other = await _office(store, npub)
    prop = await _property(store, npub, office)
    with pytest.raises(FolioError):
        await domain.record_valuation(
            store,
            npub,
            office_id=office,
            subject_ref="folio://office/missing/property/nope",
            value_usd=1,
            kind="manual",
        )
    with pytest.raises(FolioError, match="property or an asset"):
        await domain.save_stakeholder(
            store,
            npub,
            office_id=office,
            subject_ref=format_ref("office", office),
            name="Nobody",
            role="owner",
        )
    with pytest.raises(FolioError, match="this office"):
        await bookings.request_booking(
            store,
            npub,
            office_id=other,
            created_by=npub,
            subject_ref=format_ref("property", office, prop["id"]),
            starts_on="2027-01-01",
            ends_on="2027-01-02",
            holder_name="Lee",
            kind="guest",
        )
    with pytest.raises(FolioError, match="does not name"):
        await domain.record_valuation(
            store,
            npub,
            office_id=office,
            subject_ref=format_ref("property", office, "prp-missing"),
            value_usd=10,
            kind="assessed",
        )


async def test_report_asset_inventory_includes_economics_when_present(store, steward):
    _, npub = steward
    office = await _office(store, npub)
    await _property(
        store,
        npub,
        office,
        owner_name="Hill Trust",
        estimated_value_usd=500_000,
        valuation_source="zillow",
        valuation_as_of="2026-12-01",
        monthly_income_usd=2000,
        monthly_carrying_cost_usd=750,
    )
    report = await reporting.asset_inventory(store, npub, office_id=office)
    row = report["rows"][0]
    assert row["owner"] == "Hill Trust"
    assert row["estimated_value_usd"] == 500_000
    assert row["valuation_source"] == "zillow"
    assert row["valuation_as_of"] == "2026-12-01"
    assert row["net_monthly_cash_flow_usd"] == 1250
    assert "estimated_value_usd" in report["columns"]


async def test_new_tools_are_registered_with_stable_uuids_and_pagination():
    tools = await server.mcp.list_tools()
    by_name = {tool.name: tool for tool in tools}
    registry = server.runtime._tool_registry
    for name, tool_id in NEW_TOOLS.items():
        assert name in by_name
        assert tool_id in registry
        schema = by_name[name].parameters if hasattr(by_name[name], "parameters") else by_name[name].inputSchema
        properties = schema.get("properties", schema)
        if name.startswith("foliosteward_list_"):
            assert "limit" in properties
            assert "offset" in properties
    save_property = by_name["foliosteward_save_property"]
    schema = save_property.parameters if hasattr(save_property, "parameters") else save_property.inputSchema
    for field in (
        "estimated_value_usd",
        "valuation_source",
        "valuation_as_of",
        "monthly_income_usd",
        "monthly_carrying_cost_usd",
    ):
        assert field in schema.get("properties", schema)


async def test_get_record_includes_the_subject_picture(store, steward, groups):
    _, npub = steward
    office = (await access.save_office(server.runtime, store, npub, name="Hill House"))["office"]["id"]
    prop = (
        await domain.save_property(
            store,
            npub,
            office_id=office,
            name="Farmhouse",
            estimated_value_usd=250_000,
        )
    )["property"]
    found = await access.get_record(server.runtime, store, "properties", npub, prop["id"])
    assert found["row"]["economics"]["estimated_value_usd"] == 250_000
    assert found["row"]["stakeholders"] == []
    assert found["row"]["upcoming_bookings"] == []
