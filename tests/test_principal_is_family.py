"""The office's principal heads the family, seat or no seat."""

from __future__ import annotations

from foliosteward_mcp import server, teams
from tests.test_property_display_photo import _call, _join, _office, _person, groups, operator_key  # noqa: F401


async def _family(owner: str, office_id: str) -> list[dict]:
    return (await _call("list_people", npub=owner, office_id=office_id, team="family"))["rows"]


async def test_a_principal_without_a_family_team_is_family(store, groups):  # noqa: F811
    _, owner = _person()
    _, hand = _person()
    office_id = await _office(store, owner)
    await _join(owner, hand, office_id, "staff")
    await groups.dissolve(teams.team_id(office_id, "family"))

    [head] = await _family(owner, office_id)
    assert (head["npub"], head["role"], head["teams"]) == (owner, "principal", ["family", "crew", "craftsmen", "advisors"])
    assert head["name"] == ""

    await _call("save_family_office", npub=owner, office_id=office_id, name="Ashcombe", principal="Eleanor Ash")
    assert (await _family(owner, office_id))[0]["name"] == "Eleanor Ash"

    # Their own directory entry names them first, and they stay one person.
    await _call("save_person", npub=owner, office_id=office_id, name="Ellie", contact_npub=owner, nip05="ellie@ash.example")
    [head] = await _family(owner, office_id)
    assert (head["name"], head["nip05"]) == ("Ellie", "ellie@ash.example")


async def test_a_lapsed_family_seat_does_not_hide_the_principal(store, groups):  # noqa: F811
    _, owner = _person()
    office_id = await _office(store, owner)
    groups.members[(teams.team_id(office_id, "family"), owner)]["expires_at"] = 1
    assert (await teams.list_members(server.runtime, office_id, "family"))["members"] == []
    assert [row["npub"] for row in await _family(owner, office_id)] == [owner]


async def test_family_without_an_npub_is_listed_and_gains_no_seat(store, groups):  # noqa: F811
    _, owner = _person()
    office_id = await _office(store, owner)
    await _call("save_person", npub=owner, office_id=office_id, name="Cousin Theo", category="family")
    await _call("save_person", npub=owner, office_id=office_id, name="Ada Counsel", category="lawyer")

    family = await _family(owner, office_id)
    assert {row["name"] for row in family} == {"", "Cousin Theo"}  # the blank name is the principal's
    theo = next(row for row in family if row["name"] == "Cousin Theo")
    assert theo["teams"] == []
