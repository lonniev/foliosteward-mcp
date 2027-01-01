"""Where someone is, in words."""

from __future__ import annotations

from foliosteward_mcp.whereabouts import describe
from tests.test_property_display_photo import _call, _join, _office, _person, groups, operator_key  # noqa: F401

FARM = {
    "name": "Lake Lodge", "location": {"lat": 44.100, "lon": -73.300},
    "geometry": {"type": "Polygon", "coordinates": [[[-73.31, 44.09], [-73.29, 44.09], [-73.29, 44.11], [-73.31, 44.11], [-73.31, 44.09]]]},
}


def test_a_property_is_named_before_any_town():
    gate = {"name": "Gatehouse", "location": {"lat": 44.2, "lon": -73.3}}

    def said(lat: float, lon: float, **more) -> str:
        return describe({"lat": lat, "lon": lon, "town": "Panton, Vermont", **more}, [gate, FARM])

    assert said(44.108, -73.308) == "At Lake Lodge"  # inside the boundary, far from its centre
    assert said(44.2009, -73.3) == "At Gatehouse"
    assert said(44.204, -73.3) == "In Panton, Vermont"
    assert said(44.204, -73.3, accuracy_m=5000) == "At Gatehouse"  # a loose fix reaches further
    assert said(44.22, -73.3, accuracy_m=50000) == "In Panton, Vermont"
    assert describe({"lat": 1, "lon": 2}, [FARM]) == ""


async def test_the_people_list_says_it_and_keeps_a_property_from_those_who_cannot_see_it(store, groups):  # noqa: F811
    _, owner = _person()
    _, counsel = _person()
    office_id = await _office(store, owner)
    await _join(owner, counsel, office_id, "advisor")
    await _call("save_person", npub=owner, office_id=office_id, name="Counsel", contact_npub=counsel)
    await store.upsert("properties", owner, {"id": "prp-1", "office_id": office_id, **FARM})
    for npub in (owner, counsel):
        await _call("share_my_location", npub=npub, office_id=office_id, lat=44.1, lon=-73.3, town="Panton, Vermont")

    async def place(reader: str, who: str) -> str:
        page = await _call("list_people", npub=reader, office_id=office_id)
        return next(row for row in page["rows"] if row.get("npub") == who)["location"]["place"]

    assert await place(owner, owner) == "At Lake Lodge"
    assert await place(owner, counsel) == "At Lake Lodge"
    assert await place(counsel, counsel) == "In Panton, Vermont"
