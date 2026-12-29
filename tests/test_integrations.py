"""FieldData weather and unreachable errors."""

from __future__ import annotations

import pytest

from foliosteward_mcp import domain
from foliosteward_mcp.fielddata import FieldDataError


async def _property(store, npub: str) -> tuple[str, str]:
    office = (await domain.save_office(store, npub, name="Ashcombe", short="Ashcombe", principal="P", place="UK"))["office"]["id"]
    prop = (await domain.save_property(store, npub, office_id=office, name="Bibury Stone Manor", image_ref="/images/houses.jpg"))["property"]
    return office, prop["id"]


async def test_property_weather_reads_linked_fielddata_station(store, fielddata, steward):
    _, npub = steward
    _office, property_id = await _property(store, npub)
    fielddata.connected.add(npub)
    await domain.link_station(store, npub, property_id, "station-1", "Manor mast")
    weather = await domain.property_weather(store, fielddata, npub, property_id)
    assert weather["success"] is True
    assert weather["source"] == "FieldData"
    assert weather["readings"][0]["sensor_kind"] == "air_temperature"


async def test_fielddata_unreachable_is_a_clean_error(store, fielddata, steward):
    _, npub = steward
    _office, property_id = await _property(store, npub)
    fielddata.connected.add(npub)
    fielddata.unreachable = True
    await domain.link_station(store, npub, property_id, "station-1", "Manor mast")
    with pytest.raises(FieldDataError, match="could not be reached"):
        await domain.property_weather(store, fielddata, npub, property_id)

