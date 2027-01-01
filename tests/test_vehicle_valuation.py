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
    asset = (await domain.save_asset(store, npub, office_id=office, name="Field jeep", category="auto"))["asset"]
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
