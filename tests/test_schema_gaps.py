"""Live-usage schema gaps: delete, GoodEarth plots, notes, assessments, people, weather."""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from pynostr.key import PrivateKey
from tollbooth.tools.proof import ApprovalReply

from foliosteward_mcp import access, bookings, domain, people, server
from foliosteward_mcp.errors import FolioError
from foliosteward_mcp.goodearth import MemoryGoodEarth
from foliosteward_mcp.refs import format_ref
from foliosteward_mcp.store import MemoryStore
from tests.memory_groups import MemoryGroupStore

NEW_TOOLS = {
    "foliosteward_delete_property": "f4134fe4-8b53-51da-a7d2-fe16326f10c4",
    "foliosteward_list_goodearth_plots": "f54a7c2c-6578-5d19-b585-7b8486b13556",
    "foliosteward_link_goodearth_plot": "646b8d9e-aaa6-5c8b-8e53-10e61d80854e",
}


@pytest.fixture
def groups(monkeypatch):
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


def _npub() -> str:
    return PrivateKey().public_key.bech32()


async def _office(store: MemoryStore, npub: str) -> str:
    saved = await access.save_office(server.runtime, store, npub, name="VanZandt Family Estate")
    return saved["office"]["id"]


async def test_new_tools_are_registered_with_stable_uuids_and_pagination():
    tools = await server.mcp.list_tools()
    by_name = {tool.name: tool for tool in tools}
    registry = server.runtime._tool_registry
    for name, tool_id in NEW_TOOLS.items():
        assert name in by_name
        assert tool_id in registry
    plots = by_name["foliosteward_list_goodearth_plots"]
    schema = plots.parameters if hasattr(plots, "parameters") else plots.inputSchema
    properties = schema.get("properties", schema)
    assert "limit" in properties
    assert "offset" in properties
    save_property = by_name["foliosteward_save_property"]
    save_schema = save_property.parameters if hasattr(save_property, "parameters") else save_property.inputSchema
    for field in (
        "assessed_land",
        "assessed_improvements",
        "boundary_description",
        "notes",
        "estimated_value_usd",
        "valuation_source",
        "valuation_as_of",
        "monthly_income_usd",
        "monthly_carrying_cost_usd",
    ):
        assert field in save_schema.get("properties", save_schema)
    from_parcel = by_name["foliosteward_save_property_from_parcel"]
    parcel_schema = from_parcel.parameters if hasattr(from_parcel, "parameters") else from_parcel.inputSchema
    for field in (
        "estimated_value_usd",
        "valuation_source",
        "valuation_as_of",
        "monthly_income_usd",
        "monthly_carrying_cost_usd",
        "boundary_description",
        "notes",
    ):
        assert field in parcel_schema.get("properties", parcel_schema)


async def test_delete_property_removes_child_rows_and_unlinks_assets(store, steward, groups):
    _, npub = steward
    office = await _office(store, npub)
    prop = (await domain.save_property(store, npub, office_id=office, name="Primary Residence"))["property"]
    other = (await domain.save_property(store, npub, office_id=office, name="Barn"))["property"]
    ref = format_ref("property", office, prop["id"])
    other_ref = format_ref("property", office, other["id"])
    await domain.save_zone(store, npub, office_id=office, property_id=prop["id"], name="Garden")
    await domain.save_zone(store, npub, office_id=office, property_id=other["id"], name="Pasture")
    await domain.record_valuation(
        store, npub, office_id=office, subject_ref=ref, value_usd=100, kind="appraisal", as_of="2026-12-01",
    )
    await domain.save_stakeholder(store, npub, office_id=office, subject_ref=ref, name="Ada Owner", role="owner")
    await bookings.request_booking(
        store, npub, office_id=office, created_by=npub, subject_ref=ref,
        starts_on="2027-06-01", ends_on="2027-06-10", holder_name="Family", kind="family_stay",
        confirm=True, can_confirm=True,
    )
    await domain.record_valuation(
        store, npub, office_id=office, subject_ref=other_ref, value_usd=50, kind="assessed", as_of="2026-12-01",
    )
    asset = (await domain.save_asset(
        store, npub, office_id=office, category="house", name="Cottage", property_id=prop["id"],
    ))["asset"]
    await domain.save_office_services(store, npub, office, homedata_property_id=prop["id"])

    deleted = await domain.delete_property(store, npub, prop["id"])
    assert deleted["success"] is True
    with pytest.raises(FolioError):
        await store.get_row("properties", npub, prop["id"])
    zones = await store.list_rows("zones", npub, office_id=office)
    assert [row["name"] for row in zones["rows"]] == ["Pasture"]
    values = await store.list_rows("valuations", npub, office_id=office)
    assert [row["subject_ref"] for row in values["rows"]] == [other_ref]
    assert (await store.list_rows("stakeholders", npub, office_id=office))["total"] == 0
    assert (await store.list_rows("bookings", npub, office_id=office))["total"] == 0
    kept = await store.get_row("assets", npub, asset["id"])
    assert kept["property_id"] == ""
    services = (await domain.get_office_services(store, npub, office))["services"]
    assert services["homedata_property_id"] == ""
    still = await store.get_row("properties", npub, other["id"])
    assert still["name"] == "Barn"


async def test_list_and_link_existing_goodearth_plot(store, steward, goodearth):
    _, npub = steward
    office = (await domain.save_office(store, npub, name="VanZandt Family Estate"))["office"]["id"]
    prop = (await domain.save_property(store, npub, office_id=office, name="Primary Residence"))["property"]
    goodearth.connected.add(npub)
    goodearth.plots = [
        {"block_id": "map-mtgjwprp", "name": "Frogdale Farm"},
        {"block_id": "map-other", "name": "North meadow"},
    ]
    goodearth.plot_stations["map-mtgjwprp"] = {"station_id": "station-1", "name": "Manor mast"}

    listed = await domain.list_goodearth_plots(goodearth, npub, limit=1, offset=0)
    assert listed["success"] is True
    assert listed["total"] == 2
    assert listed["rows"][0]["plot_id"] == "map-mtgjwprp"
    page_two = await domain.list_goodearth_plots(goodearth, npub, limit=1, offset=1)
    assert page_two["rows"][0]["name"] == "North meadow"

    linked = await domain.link_goodearth_plot(
        store, goodearth, npub, npub,
        office_id=office, property_id=prop["id"], goodearth_plot_id="map-mtgjwprp",
    )
    assert linked["goodearth_plot_id"] == "map-mtgjwprp"
    assert linked["property"]["goodearth_plot_id"] == "map-mtgjwprp"
    assert linked["property"]["fielddata_station_id"] == "station-1"
    assert linked["property"]["fielddata_station_name"] == "Manor mast"
    assert any(call[1] == "block_list" for call in goodearth.calls)
    assert all(call[1] != "block_save" for call in goodearth.calls)


async def test_link_goodearth_plot_succeeds_without_station_metadata(store, steward, goodearth):
    _, npub = steward
    office = (await domain.save_office(store, npub, name="VanZandt Family Estate"))["office"]["id"]
    prop = (await domain.save_property(store, npub, office_id=office, name="Primary Residence"))["property"]
    goodearth.connected.add(npub)
    goodearth.plots = [{"block_id": "map-mtgjwprp", "name": "Frogdale Farm"}]
    linked = await domain.link_goodearth_plot(
        store, goodearth, npub, npub,
        office_id=office, property_id=prop["id"], goodearth_plot_id="map-mtgjwprp",
    )
    assert linked["property"]["goodearth_plot_id"] == "map-mtgjwprp"
    assert not linked["property"].get("fielddata_station_id")


async def test_list_goodearth_plots_degrades_when_peer_is_down_or_disconnected(goodearth):
    npub = _npub()
    missing = await domain.list_goodearth_plots(goodearth, npub)
    assert missing["success"] is False
    assert missing["error_code"] == "goodearth_connect"
    goodearth.connected.add(npub)
    goodearth.unreachable = True
    down = await domain.list_goodearth_plots(goodearth, npub)
    assert down["success"] is False
    assert down["error_code"] == "goodearth_unavailable"


async def test_link_goodearth_plot_still_saves_when_goodearth_is_down(store, steward, goodearth):
    _, npub = steward
    office = (await domain.save_office(store, npub, name="VanZandt Family Estate"))["office"]["id"]
    prop = (await domain.save_property(store, npub, office_id=office, name="Primary Residence"))["property"]
    goodearth.unreachable = True
    linked = await domain.link_goodearth_plot(
        store, goodearth, npub, npub,
        office_id=office, property_id=prop["id"], goodearth_plot_id="map-mtgjwprp",
    )
    assert linked["property"]["goodearth_plot_id"] == "map-mtgjwprp"


async def test_boundary_description_and_notes_persist_and_survive_blank_update(store, steward):
    _, npub = steward
    office = (await domain.save_office(store, npub, name="VanZandt Family Estate"))["office"]["id"]
    saved = (await domain.save_property(
        store, npub, office_id=office, name="Primary Residence",
        boundary_description="From the stone wall at the lane, clockwise around the paddock.",
        notes="Primary residence of the VanZandt family.",
    ))["property"]
    assert saved["boundary_description"].startswith("From the stone wall")
    assert saved["notes"] == "Primary residence of the VanZandt family."
    again = (await domain.save_property(
        store, npub, office_id=office, name="Primary Residence", property_id=saved["id"],
    ))["property"]
    assert again["boundary_description"] == saved["boundary_description"]
    assert again["notes"] == saved["notes"]
    blank = (await domain.save_property(
        store, npub, office_id=office, name="Primary Residence", property_id=saved["id"],
        boundary_description="", notes="",
    ))["property"]
    assert blank["notes"] == saved["notes"]


async def test_assessed_split_and_economics_on_save_property(store, steward):
    _, npub = steward
    office = (await domain.save_office(store, npub, name="VanZandt Family Estate"))["office"]["id"]
    saved = (await domain.save_property(
        store, npub, office_id=office, name="Primary Residence",
        assessed_land=120000, assessed_improvements=340000, assessed_total=460000,
        estimated_value_usd=510000, valuation_source="appraisal", valuation_as_of="2026-11-01",
        monthly_income_usd=0, monthly_carrying_cost_usd=1800,
    ))["property"]
    assert saved["assessed_land"] == 120000
    assert saved["assessed_improvements"] == 340000
    assert saved["estimated_value_usd"] == 510000
    kept = (await domain.save_property(
        store, npub, office_id=office, name="Primary Residence", property_id=saved["id"],
    ))["property"]
    assert kept["assessed_land"] == 120000
    assert kept["assessed_improvements"] == 340000
    assert kept["valuation_source"] == "appraisal"
    assert kept["monthly_carrying_cost_usd"] == 1800


async def test_save_property_from_parcel_keeps_economics_notes_and_assessed_split(store, steward, goodearth):
    _, npub = steward
    office = (await domain.save_office(store, npub, name="VanZandt Family Estate"))["office"]["id"]
    goodearth.connected.add(npub)
    goodearth.parcel = {
        "source_id": "vt-addison",
        "record_id": "r1",
        "parcel_id": "VT-1",
        "address": "12 Town Hill Rd",
        "town": "Middlebury",
        "assessed_land": 10,
        "assessed_improvements": 20,
        "assessed_total": 30,
        "geometry": {"type": "Polygon", "coordinates": [[[0, 0], [1, 0], [1, 1], [0, 0]]]},
    }
    saved = await domain.save_property_from_parcel(
        store, npub, goodearth, npub, office_id=office, source_id="vt-addison", record_id="r1",
        name="Primary Residence",
        estimated_value_usd=510000, valuation_source="appraisal", valuation_as_of="2026-11-01",
        monthly_income_usd=100, monthly_carrying_cost_usd=40,
        assessed_land=120000, assessed_improvements=340000,
        boundary_description="Clockwise from the lane gate.",
        notes="Held as the primary residence.",
    )
    prop = saved["property"]
    assert prop["estimated_value_usd"] == 510000
    assert prop["valuation_source"] == "appraisal"
    assert prop["monthly_income_usd"] == 100
    assert prop["assessed_land"] == 120000
    assert prop["assessed_improvements"] == 340000
    assert prop["boundary_description"] == "Clockwise from the lane gate."
    assert prop["notes"] == "Held as the primary residence."
    again = await domain.save_property_from_parcel(
        store, npub, goodearth, npub, office_id=office, source_id="vt-addison", record_id="r1",
        name="Primary Residence", property_id=prop["id"],
    )
    assert again["property"]["estimated_value_usd"] == 510000
    assert again["property"]["notes"] == "Held as the primary residence."
    assert again["property"]["assessed_land"] == 120000


async def test_save_person_allows_blank_npub_and_lists_placeholder(store, groups):
    owner = _npub()
    office_id = await _office(store, owner)
    saved = await people.save_person(
        store, owner, office_id=office_id, name="Family Cousin", category="family", role="cousin",
        contact_npub="", notes="No Nostr key yet.",
    )
    assert saved["entry"]["npub"] == ""
    assert saved["sign_in"] is False
    owner_row = await people.save_person(
        store, owner, office_id=office_id, name="Pat Owner", category="owner", role="owner",
    )
    assert owner_row["entry"]["category"] == "owner"
    page = await people.list_people(server.runtime, store, owner, office_id=office_id, limit=20, offset=0)
    names = {row["name"]: row for row in page["rows"]}
    assert names["Family Cousin"]["npub"] == ""
    assert names["Family Cousin"]["category"] == "family"
    assert names["Pat Owner"]["category"] == "owner"
    updated = await people.save_person(
        store, owner, office_id=office_id, name="Family Cousin", category="family",
        notes="Still waiting on a key.", entry_id=saved["entry"]["id"],
    )
    assert updated["entry"]["notes"] == "Still waiting on a key."
    with pytest.raises(FolioError, match="Nostr key"):
        await people.set_team(server.runtime, office_id, owner, "", "family", present=True)


async def test_property_weather_uses_linked_goodearth_plot_station(store, steward, fielddata, goodearth):
    _, npub = steward
    office = (await domain.save_office(store, npub, name="VanZandt Family Estate"))["office"]["id"]
    prop = (await domain.save_property(store, npub, office_id=office, name="Primary Residence"))["property"]
    goodearth.connected.add(npub)
    fielddata.connected.add(npub)
    goodearth.plots = [{"block_id": "map-mtgjwprp", "name": "Frogdale Farm"}]
    goodearth.plot_stations["map-mtgjwprp"] = {"station_id": "station-1", "name": "Manor mast"}
    await domain.link_goodearth_plot(
        store, goodearth, npub, npub,
        office_id=office, property_id=prop["id"], goodearth_plot_id="map-mtgjwprp",
    )
    weather = await domain.property_weather(
        store, fielddata, npub, prop["id"], goodearth=goodearth, caller=npub,
    )
    assert weather["success"] is True
    assert weather["source"] == "FieldData"
    assert weather["station"]["station_id"] == "station-1"
    stored = await store.get_row("properties", npub, prop["id"])
    assert stored["fielddata_station_id"] == "station-1"


async def test_property_weather_falls_back_to_goodearth_plot_conditions(store, steward, fielddata, goodearth):
    _, npub = steward
    office = (await domain.save_office(store, npub, name="VanZandt Family Estate"))["office"]["id"]
    prop = (await domain.save_property(store, npub, office_id=office, name="Primary Residence"))["property"]
    goodearth.connected.add(npub)
    goodearth.plots = [{"block_id": "map-mtgjwprp", "name": "Frogdale Farm"}]
    goodearth.plot_stations["map-mtgjwprp"] = {"station_id": "station-1", "name": "Manor mast"}
    prop["goodearth_plot_id"] = "map-mtgjwprp"
    await store.upsert("properties", npub, prop)
    weather = await domain.property_weather(
        store, fielddata, npub, prop["id"], goodearth=goodearth, caller=npub,
    )
    assert weather["success"] is True
    assert weather["source"] == "GoodEarth"
    assert weather["readings"][0]["sensor_kind"] == "air_temperature"


async def test_property_weather_degrades_when_peers_are_down(store, steward, fielddata, goodearth):
    _, npub = steward
    office = (await domain.save_office(store, npub, name="VanZandt Family Estate"))["office"]["id"]
    prop = (await domain.save_property(store, npub, office_id=office, name="Primary Residence"))["property"]
    prop["goodearth_plot_id"] = "map-mtgjwprp"
    await store.upsert("properties", npub, prop)
    goodearth.unreachable = True
    fielddata.unreachable = True
    with pytest.raises(FolioError):
        await domain.property_weather(
            store, fielddata, npub, prop["id"], goodearth=goodearth, caller=npub,
        )


def test_memory_goodearth_starts_empty():
    peer = MemoryGoodEarth()
    assert peer.plots == []
