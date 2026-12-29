"""Parcel lookup through GoodEarth, address fallback, and user-drawn boundaries."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from foliosteward_mcp import domain
from foliosteward_mcp.errors import FolioError
from foliosteward_mcp.geocode import configure_get_json, locate_address
from foliosteward_mcp.goodearth import GoodEarthNotConnected

FIXTURE = Path(__file__).parent / "fixtures" / "goodearth_parcel.json"
CENSUS = Path(__file__).parent / "fixtures" / "census_middlebury_vt.json"


def _parcel() -> dict:
    return json.loads(FIXTURE.read_text(encoding="utf-8"))["rows"][0]


@pytest.fixture
def peer(goodearth):
    goodearth.parcel = _parcel()
    return goodearth


async def test_lookup_asks_goodearth_as_the_calling_steward(peer, steward):
    _, npub = steward
    peer.connected.add(npub)
    result = await domain.lookup_public_parcel(peer, npub, "SPAN 387-120-11531, Middlebury, VT", limit=5, offset=0)
    assert result["status"] == "ok"
    row = result["rows"][0]
    assert row["parcel_id"] == "387-120-11531"
    assert row["town"] == "MIDDLEBURY"
    assert row["county"] == "Addison County"
    assert row["assessed_total"] == 234200
    assert row["deed_book"] == "318"
    assert row["geometry"]["type"] == "Polygon"
    assert peer.calls[-1][0] == npub
    assert peer.calls[-1][1] == "parcel_outline"


async def test_lookup_reports_funding_and_outage_without_raw_errors(peer, steward):
    _, npub = steward
    peer.connected.add(npub)
    peer.unfunded = True
    funded = await domain.lookup_public_parcel(peer, npub, "387-120-11531, Middlebury, VT")
    assert funded["success"] is False
    assert funded["error_code"] == "insufficient_balance"
    assert funded["message"] == "Needs funding."
    peer.unfunded = False
    peer.unreachable = True
    down = await domain.lookup_public_parcel(peer, npub, "387-120-11531, Middlebury, VT")
    assert down["error_code"] == "parcel_unavailable"
    assert down["message"] == "Parcel service not available. Try later."


async def test_save_refresh_keeps_steward_values_and_offers_goodearth(store, peer, steward):
    _, npub = steward
    peer.connected.add(npub)
    office = (await domain.save_office(store, npub, name="VanZandt", short="VanZandt", principal="P", place="VT"))["office"]["id"]
    estate = (await domain.save_estate(store, npub, office_id=office, name="Home estate"))["estate"]["id"]
    lookup = await domain.lookup_public_parcel(peer, npub, "387-120-11531, Middlebury, VT")
    candidate = lookup["rows"][0]
    saved = await domain.save_property_from_parcel(
        store, npub, peer, npub, office_id=office, estate_id=estate,
        source_id=candidate["source_id"], record_id=candidate["record_id"],
        name="Case Street parcel",
    )
    prop = saved["property"]
    assert prop["parcel_id"] == "387-120-11531"
    assert prop["geometry"]["type"] == "Polygon"
    assert saved["goodearth_offer"]["action"] == "create_goodearth_plot"

    edited = await domain.save_property(
        store, npub, office_id=office, estate_id=estate, property_id=prop["id"],
        name="Case Street parcel", address="Steward address",
    )
    assert edited["property"]["address"] == "Steward address"
    refreshed = await domain.refresh_property_record(store, npub, prop["id"], peer, npub)
    assert refreshed["property"]["address"] == "Steward address"
    assert "address" in refreshed["kept_steward_fields"]
    assert refreshed["property"]["assessed_total"] == 234200

    with pytest.raises(GoodEarthNotConnected):
        peer.connected.clear()
        await domain.create_goodearth_plot(store, peer, npub, prop["id"])
    peer.connected.add(npub)
    plotted = await domain.create_goodearth_plot(store, peer, npub, prop["id"])
    assert plotted["plot_id"]
    assert peer.plots[0]["geometry"]["type"] == "Polygon"


async def test_locate_address_uses_census_and_not_goodearth(peer):
    async def census(url: str, params: dict | None = None):
        assert "geocoding.geo.census.gov" in url
        return json.loads(CENSUS.read_text(encoding="utf-8"))

    configure_get_json(census)
    try:
        answer = await locate_address("4029 Case Street, Middlebury, VT")
    finally:
        configure_get_json(None)
    assert answer["status"] == "ok"
    assert answer["match"]["state"] == "VT"
    assert peer.calls == []


async def test_user_drawn_boundary_is_labeled_and_a_pin_cannot_become_a_plot(store, peer, steward):
    _, npub = steward
    office = (await domain.save_office(store, npub, name="Ashcombe", short="Ashcombe", principal="P", place="VT"))["office"]["id"]
    drawn = await domain.save_user_drawn_boundary(
        store, npub, office_id=office, name="Drawn meadow",
        geometry={"type": "Polygon", "coordinates": [[[-73.1, 44.0], [-73.09, 44.0], [-73.09, 44.01], [-73.1, 44.0]]]},
    )
    assert drawn["property"]["location"]["source"] == "Drawn on map"
    assert drawn["property"]["location"]["lat"] == pytest.approx(44.003333, abs=1e-6)
    assert drawn["property"]["source_id"] == "user-drawn"
    pin = await domain.save_user_drawn_boundary(
        store, npub, office_id=office, name="Gate pin",
        geometry={"type": "Point", "coordinates": [-73.1, 44.0]},
    )
    assert pin["property"]["geometry"]["type"] == "Point"
    assert pin["goodearth_offer"] is None
    peer.connected.add(npub)
    with pytest.raises(FolioError, match="boundary"):
        await domain.create_goodearth_plot(store, peer, npub, pin["property"]["id"])


async def test_create_plot_requires_geometry(store, steward, goodearth):
    _, npub = steward
    office = (await domain.save_office(store, npub, name="Ashcombe", short="Ashcombe", principal="P", place="UK"))["office"]["id"]
    prop = (await domain.save_property(store, npub, office_id=office, name="No bounds"))["property"]
    goodearth.connected.add(npub)
    with pytest.raises(FolioError, match="boundary"):
        await domain.create_goodearth_plot(store, goodearth, npub, prop["id"])
