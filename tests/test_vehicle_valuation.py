"""A market estimate keeps its basis, and the playbook that produces one names real tools."""

from __future__ import annotations

import re

import pytest

from foliosteward_mcp import catalog, descriptors, domain, server
from foliosteward_mcp.errors import FolioError
from foliosteward_mcp.refs import format_ref


async def test_a_market_estimate_keeps_its_basis(store, steward):
    _, npub = steward
    office = (await domain.save_office(store, npub, name="Ashcombe", short="Ash", principal="P", place="Cotswolds"))["office"]["id"]
    asset = (await domain.save_asset(store, npub, office_id=office, name="Field jeep", tags="Auto"))["asset"]
    base = {"office_id": office, "subject_ref": format_ref("asset", office, asset["id"]), "value_usd": 9000, "kind": "market_estimate"}
    await domain.record_valuation(
        store, npub, **base, source="Guide, private party", as_of="2027-01-01", condition="Very Good",
        usage_reading=41000, usage_unit="Miles", low_usd=8500, high_usd=9500,
    )
    row = descriptors.light_page("valuations", await domain.list_valuations(store, npub, office_id=office))["rows"][0]
    assert (row["source"], row["as_of"], row["condition"]) == ("Guide, private party", "2027-01-01", "very_good")
    assert (row["usage_reading"], row["usage_unit"], row["low_usd"], row["high_usd"]) == (41000, "miles", 8500, 9500)

    plain = (await domain.record_valuation(store, npub, **base))["valuation"]
    assert plain["condition"] == "" and plain["usage_reading"] is None
    for bad in ({"condition": "mint"}, {"usage_reading": 5}, {"usage_unit": "miles"}, {"usage_reading": 5, "usage_unit": "laps"},
                {"low_usd": 2, "high_usd": 1}, {"low_usd": -1}):
        with pytest.raises(FolioError):
            await domain.record_valuation(store, npub, **base, **bad)


async def test_the_valuation_playbook_names_only_real_tools():
    body = catalog.get_playbook("vehicle-valuation")["body"]
    named = set(re.findall(r"`(foliosteward_[a-z_]+)`", body))
    live = {tool.name for tool in await server.mcp.list_tools()}
    assert {"foliosteward_record_valuation", "foliosteward_save_asset"} <= named <= live
    assert catalog.get_playbook("asset-from-title")


async def test_a_valuation_keeps_the_sales_it_rests_on(store, steward):
    _, npub = steward
    office = (await domain.save_office(store, npub, name="Ashcombe", short="Ash", principal="P", place="Cotswolds"))["office"]["id"]
    house = (await domain.save_property(store, npub, office_id=office, name="Mill House"))["property"]
    base = {"office_id": office, "subject_ref": format_ref("property", office, house["id"]), "value_usd": 900000, "kind": "market_estimate"}
    sale = {"label": "Mill Lane", "price_usd": 875000, "basis": "Sold", "on": "2026-10-09", "url": "https://example.com/1"}
    saved = (await domain.record_valuation(store, npub, **base, comparables=[sale]))["valuation"]
    # An update that leaves them out keeps them.
    await domain.record_valuation(store, npub, **base, valuation_id=saved["id"])
    row = descriptors.light_page("valuations", await domain.list_valuations(store, npub, office_id=office))["rows"][0]
    assert row["comparables"] == [{**sale, "price_usd": 875000.0, "basis": "sold", "detail": "", "source": ""}]
    for bad in ({"price_usd": 0}, {"price_usd": "nan"}, {"basis": "guess"}, {"label": ""}, {"url": "javascript:alert(1)"}, {"on": "last May"}):
        with pytest.raises(FolioError):
            await domain.record_valuation(store, npub, **base, comparables=[{**sale, **bad}])
    with pytest.raises(FolioError):
        await domain.record_valuation(store, npub, **base, comparables=[sale] * 13)


async def test_the_property_playbook_names_only_real_tools():
    named = set(re.findall(r"`(foliosteward_[a-z_]+)`", catalog.get_playbook("property-valuation")["body"]))
    live = {tool.name for tool in await server.mcp.list_tools()}
    assert {"foliosteward_record_valuation", "foliosteward_save_property"} <= named <= live
