"""Pin the current list payload, then keep lists light after the split."""

from __future__ import annotations

from foliosteward_mcp import domain, server


async def _body(tool_name: str, **arguments):
    tool = await server.mcp.get_tool(f"foliosteward_{tool_name}")
    return await tool.fn.__wrapped__(**arguments)


async def test_list_properties_currently_returns_the_full_record(store, steward):
    _, npub = steward
    office = (await domain.save_office(store, npub, name="VanZandt Family Estate"))["office"]["id"]
    saved = (await domain.save_property(
        store, npub, office_id=office, name="Primary Residence",
        address="205 Ridgeline Road", town="Panton", parcel_id="652-148-10253",
        acreage=21.3, assessed_total=774100, notes="Grand list.",
        boundary_description="Beginning at the southeast corner.",
    ))["property"]
    page = await domain.list_collection(store, "properties", npub, office_id=office, limit=20, offset=0)
    row = page["rows"][0]
    assert row["id"] == saved["id"]
    assert row["notes"] == "Grand list."
    assert row["boundary_description"] == "Beginning at the southeast corner."
    assert row["address"] == "205 Ridgeline Road"
    assert page["limit"] == 20
    assert page["offset"] == 0
